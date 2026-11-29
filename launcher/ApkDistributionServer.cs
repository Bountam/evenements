using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace InsertechEvenements
{
    // Petit serveur HTTP LAN démarré uniquement à la demande pour installer l'APK sur de nouvelles tablettes
    // en scannant un code QR depuis le PC hôte, 100 % hors-ligne sur le Wi-Fi de l'événement.
    // N'expose jamais les données SQLite ou d'événements : uniquement la page de téléchargement et l'APK.
    sealed class ApkDistributionServer : IDisposable
    {
        const int StartPort = 47640;
        const int EndPort = 47649;
        static readonly TimeSpan AutoStopIdleAfter = TimeSpan.FromMinutes(15);

        readonly object stateLock = new object();
        TcpListener listener;
        CancellationTokenSource cts;
        string apkPath = "";
        string versionName = "";
        long apkSize = 0;
        long lastActivityTicks = DateTime.UtcNow.Ticks;

        public bool IsRunning
        {
            get { lock (stateLock) return listener != null; }
        }

        public int Port
        {
            get { lock (stateLock) return listener != null ? ((IPEndPoint)listener.LocalEndpoint).Port : 0; }
        }

        public void Start(string path, string version, long size)
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path))
                throw new InvalidOperationException("Aucun fichier APK en cache sur ce PC.");

            lock (stateLock)
            {
                apkPath = path;
                versionName = version ?? "";
                apkSize = size;
                Interlocked.Exchange(ref lastActivityTicks, DateTime.UtcNow.Ticks);
                if (listener != null) return;

                TcpListener created = null;
                for (int p = StartPort; p <= EndPort && created == null; p++)
                {
                    try
                    {
                        var l = new TcpListener(IPAddress.Any, p);
                        l.Start();
                        created = l;
                    }
                    catch (SocketException) { }
                }
                if (created == null)
                {
                    created = new TcpListener(IPAddress.Any, 0);
                    created.Start();
                }

                listener = created;
                cts = new CancellationTokenSource();
                var token = cts.Token;
                Task.Run(() => AcceptLoop(created, token), token);
                Task.Run(() => WatchIdle(token), token);
            }
        }

        public void UpdateMetadata(string path, string version, long size)
        {
            lock (stateLock)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path))
                {
                    apkPath = path;
                    versionName = version ?? "";
                    apkSize = size;
                }
            }
        }

        public void Stop()
        {
            lock (stateLock)
            {
                try { cts?.Cancel(); } catch { }
                try { listener?.Stop(); } catch { }
                cts = null;
                listener = null;
            }
        }

        async Task WatchIdle(CancellationToken token)
        {
            try
            {
                while (!token.IsCancellationRequested)
                {
                    await Task.Delay(TimeSpan.FromSeconds(30), token);
                    var idle = DateTime.UtcNow - new DateTime(Interlocked.Read(ref lastActivityTicks), DateTimeKind.Utc);
                    if (idle > AutoStopIdleAfter)
                    {
                        Stop();
                        return;
                    }
                }
            }
            catch (OperationCanceledException) { }
            catch { }
        }

        async Task AcceptLoop(TcpListener activeListener, CancellationToken token)
        {
            while (!token.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await activeListener.AcceptTcpClientAsync(); }
                catch { return; }
                _ = Task.Run(() => HandleClient(client), token);
            }
        }

        async Task HandleClient(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 10000;
                    client.SendTimeout = 60000;
                    var stream = client.GetStream();
                    string requestLine = await ReadRequestLine(stream);
                    if (string.IsNullOrEmpty(requestLine)) return;

                    var parts = requestLine.Split(' ');
                    if (parts.Length < 2) return;
                    string method = parts[0].ToUpperInvariant();
                    string rawPath = parts[1];
                    int q = rawPath.IndexOf('?');
                    string path = q >= 0 ? rawPath.Substring(0, q) : rawPath;

                    Interlocked.Exchange(ref lastActivityTicks, DateTime.UtcNow.Ticks);

                    if (method != "GET" && method != "HEAD")
                    {
                        await WriteText(stream, 405, "text/plain; charset=utf-8", "Method Not Allowed");
                        return;
                    }

                    if (path == "/" || path == "/index.html")
                    {
                        string ver;
                        long size;
                        lock (stateLock) { ver = versionName; size = apkSize; }
                        await WriteText(stream, 200, "text/html; charset=utf-8", BuildLandingHtml(ver, size), method == "HEAD");
                        return;
                    }

                    if (path == "/InsertechEvenements-Android.apk" || path == "/apk")
                    {
                        string currentPath;
                        lock (stateLock) currentPath = apkPath;
                        if (string.IsNullOrEmpty(currentPath) || !File.Exists(currentPath))
                        {
                            await WriteText(stream, 404, "text/plain; charset=utf-8", "APK introuvable sur le PC.");
                            return;
                        }

                        var fi = new FileInfo(currentPath);
                        var head =
                            "HTTP/1.1 200 OK\r\n" +
                            "Content-Type: application/vnd.android.package-archive\r\n" +
                            "Content-Disposition: attachment; filename=\"InsertechEvenements-Android.apk\"\r\n" +
                            "Cache-Control: no-store\r\n" +
                            $"Content-Length: {fi.Length}\r\n" +
                            "Connection: close\r\n\r\n";
                        var headBytes = Encoding.ASCII.GetBytes(head);
                        await stream.WriteAsync(headBytes, 0, headBytes.Length);

                        if (method == "GET")
                        {
                            using var fs = new FileStream(currentPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
                            await fs.CopyToAsync(stream, 65536);
                        }
                        await stream.FlushAsync();
                        return;
                    }

                    await WriteText(stream, 404, "text/plain; charset=utf-8", "Not Found");
                }
                catch
                {
                    // Client fermé ou transfert interrompu
                }
            }
        }

        static async Task<string> ReadRequestLine(NetworkStream stream)
        {
            var buf = new byte[4096];
            int total = 0;
            while (total < buf.Length)
            {
                int n = await stream.ReadAsync(buf, total, buf.Length - total);
                if (n <= 0) break;
                total += n;
                string txt = Encoding.ASCII.GetString(buf, 0, total);
                if (txt.Contains("\r\n\r\n"))
                {
                    int idx = txt.IndexOf('\r');
                    return idx > 0 ? txt.Substring(0, idx) : txt;
                }
            }
            return "";
        }

        static async Task WriteText(NetworkStream stream, int status, string contentType, string content, bool headOnly = false)
        {
            string reason = status == 200 ? "OK" : status == 404 ? "Not Found" : "Error";
            var body = Encoding.UTF8.GetBytes(content);
            var head =
                $"HTTP/1.1 {status} {reason}\r\n" +
                $"Content-Type: {contentType}\r\n" +
                "Cache-Control: no-store\r\n" +
                $"Content-Length: {body.Length}\r\n" +
                "Connection: close\r\n\r\n";
            var h = Encoding.ASCII.GetBytes(head);
            await stream.WriteAsync(h, 0, h.Length);
            if (!headOnly) await stream.WriteAsync(body, 0, body.Length);
            await stream.FlushAsync();
        }

        static string BuildLandingHtml(string version, long sizeBytes)
        {
            string vLabel = string.IsNullOrWhiteSpace(version) ? "" : $" v{WebUtility.HtmlEncode(version)}";
            string mb = sizeBytes > 0 ? $" ({(sizeBytes / 1024.0 / 1024.0):0.0} Mo)" : "";
            return $@"<!DOCTYPE html>
<html lang=""fr"">
<head>
<meta charset=""utf-8"">
<meta name=""viewport"" content=""width=device-width, initial-scale=1"">
<title>Installer Insertech Événements{vLabel}</title>
<style>
  body{{margin:0;padding:24px;font-family:system-ui,-apple-system,sans-serif;background:#180A2b;color:#f1f5f9;display:flex;min-height:100dvh;box-sizing:border-box;align-items:center;justify-content:center}}
  .card{{max-width:440px;width:100%;background:#24123d;border:2px solid rgba(158,205,51,.5);border-radius:24px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.45)}}
  .tag{{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(158,205,51,.15);color:#9ecd33;font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:.06em}}
  h1{{margin:12px 0 6px;font-size:24px;line-height:1.2}}
  p{{margin:0 0 18px;color:#cbd5e1;font-size:15px;line-height:1.45}}
  .btn{{display:block;width:100%;box-sizing:border-box;text-align:center;padding:16px 20px;border-radius:16px;background:#9ecd33;color:#180A2b;font-weight:900;font-size:17px;text-decoration:none}}
  ol{{margin:20px 0 0;padding-left:20px;color:#e2e8f0;font-size:14px;line-height:1.6}}
  li+li{{margin-top:8px}}
</style>
</head>
<body>
  <main class=""card"">
    <span class=""tag"">Réseau local Insertech · Hors-ligne</span>
    <h1>Insertech Événements{vLabel}</h1>
    <p>Téléchargez l'application Android directement depuis le PC de l'événement{WebUtility.HtmlEncode(mb)}.</p>
    <a class=""btn"" href=""/InsertechEvenements-Android.apk"" download=""InsertechEvenements-Android.apk"">Télécharger l'application (.apk)</a>
    <ol>
      <li>Touchez le bouton vert ci-dessus pour lancer le téléchargement.</li>
      <li>Ouvrez le fichier téléchargé depuis la barre de notification.</li>
      <li>Acceptez <strong>Installer</strong> (ou autorisez l'installation la 1re fois).</li>
    </ol>
  </main>
</body>
</html>";
        }

        public void Dispose() => Stop();
    }
}
