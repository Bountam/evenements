using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Data.Sqlite;

namespace InsertechEvenements
{
    // Sauvegarde persistante SQLite du PC principal.
    // L'interface (dans Edge/Chrome) envoie l'état complet de sa base à ce petit serveur, qui l'écrit dans
    // %LOCALAPPDATA%\InsertechEvenements\insertech.db. Il n'écoute que sur 127.0.0.1 : le pare-feu Windows
    // ne filtre pas cette boucle locale, aucun droit administrateur n'est nécessaire. Une clé aléatoire,
    // passée dans l'adresse de la page, empêche tout autre site ouvert sur le PC de lire ou d'écrire.
    sealed class StorageCompanion : IDisposable
    {
        static readonly string[] Tables =
        {
            "events",
            "tickets",
            "technicians",
            "participants",
            "attendees",
            "repairGuides",
            "workshopNotes",
            "guideFeedback"
        };
        const int PreferredPort = 47615;
        const int MaxBodyBytes = 128 * 1024 * 1024;
        const int MaxImageBytes = 8 * 1024 * 1024;
        const string GithubLatestReleaseApi = "https://api.github.com/repos/Bountam/evenements/releases/latest";
        const string ApkAssetName = "InsertechEvenements-Android.apk";
        static readonly HttpClient ImageHttpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(8) };
        static readonly HttpClient GithubHttpClient = CreateGithubHttpClient();
        static readonly HttpClient RestartersHttpClient = CreateRestartersHttpClient();

        readonly string appDataDir;
        readonly string dbPath;
        readonly string apkCacheDir;
        readonly int preferredPort;
        readonly bool persistToken;
        readonly object dbLock = new object();
        readonly object apkLock = new object();
        // Tablettes du réseau local trouvées par balayage sortant (voir TabletDiscovery.cs)
        readonly TabletDiscovery discovery = new TabletDiscovery();
        readonly ApkDistributionServer apkServer = new ApkDistributionServer();
        readonly KiwixCompanion kiwix;
        readonly PublicMediaCompanion publicMedia;
        readonly SystemCompanion system;
        TcpListener listener;
        public int Port { get; private set; }
        public string Token { get; private set; }
        long lastRequestTicks = DateTime.UtcNow.Ticks;

        public StorageCompanion(string appDataDir, int preferredPort = PreferredPort, bool persistToken = false)
        {
            this.appDataDir = appDataDir;
            dbPath = Path.Combine(appDataDir, "insertech.db");
            apkCacheDir = Path.Combine(appDataDir, "apk");
            this.preferredPort = preferredPort > 0 && preferredPort < 65535 ? preferredPort : PreferredPort;
            this.persistToken = persistToken;
            kiwix = new KiwixCompanion(appDataDir);
            publicMedia = new PublicMediaCompanion(appDataDir);
            system = new SystemCompanion(appDataDir);
        }

        static HttpClient CreateGithubHttpClient()
        {
            var client = new HttpClient { Timeout = TimeSpan.FromSeconds(90) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("InsertechEvenements-PC");
            return client;
        }

        static HttpClient CreateRestartersHttpClient()
        {
            var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("InsertechEvenements-PC");
            return client;
        }

        public TimeSpan IdleFor => DateTime.UtcNow - new DateTime(Interlocked.Read(ref lastRequestTicks), DateTimeKind.Utc);

        public void Start()
        {
            SQLitePCL.Batteries_V2.Init();
            InitDatabase();
            BackupOnStart();
            kiwix.Start();
            publicMedia.Start();

            Token = ResolveCompanionToken();
            for (int port = preferredPort; port < preferredPort + 10 && listener == null; port++)
            {
                try
                {
                    var l = new TcpListener(IPAddress.Loopback, port);
                    l.Start();
                    listener = l;
                }
                catch (SocketException) { }
            }
            if (listener == null)
            {
                listener = new TcpListener(IPAddress.Loopback, 0);
                listener.Start();
            }
            Port = ((IPEndPoint)listener.LocalEndpoint).Port;
            Task.Run(AcceptLoop);
        }

        SqliteConnection Open()
        {
            var c = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = dbPath }.ToString());
            c.Open();
            return c;
        }

        void InitDatabase()
        {
            using var c = Open();
            using var cmd = c.CreateCommand();
            cmd.CommandText =
                "PRAGMA journal_mode=WAL;" +
                "CREATE TABLE IF NOT EXISTS records (tbl TEXT NOT NULL, id TEXT NOT NULL, event_id TEXT, json TEXT NOT NULL, PRIMARY KEY (tbl, id));" +
                "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);";
            cmd.ExecuteNonQuery();
        }

        // Une copie de la base à chaque lancement (10 gardées) : un mauvais enregistrement reste rattrapable
        void BackupOnStart()
        {
            try
            {
                string dir = Path.Combine(Path.GetDirectoryName(dbPath), "sauvegardes-sqlite");
                Directory.CreateDirectory(dir);
                using (var src = Open())
                using (var dst = new SqliteConnection($"Data Source={Path.Combine(dir, $"insertech-{DateTime.Now:yyyyMMdd-HHmmss}.db")}"))
                {
                    dst.Open();
                    src.BackupDatabase(dst);
                }
                var files = new List<string>(Directory.GetFiles(dir, "insertech-*.db"));
                files.Sort(StringComparer.Ordinal);
                for (int i = 0; i < files.Count - 10; i++) File.Delete(files[i]);
            }
            catch
            {
                // La sauvegarde de lancement est un filet de plus, jamais bloquante
            }
        }

        async Task AcceptLoop()
        {
            while (true)
            {
                TcpClient client;
                try { client = await listener.AcceptTcpClientAsync(); }
                catch { return; }
                _ = Task.Run(() => Handle(client));
            }
        }

        async Task Handle(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 15000;
                    client.NoDelay = true;
                    client.SendBufferSize = 262144;
                    var stream = client.GetStream();
                    var (method, target, headers, body) = await ReadRequest(stream);
                    if (method == null) return;
                    Interlocked.Exchange(ref lastRequestTicks, DateTime.UtcNow.Ticks);

                    if (method == "OPTIONS")
                    {
                        await Write(stream, 204, "");
                        return;
                    }

                    string path = target, query = "";
                    int q = target.IndexOf('?');
                    if (q >= 0) { path = target.Substring(0, q); query = target.Substring(q + 1); }
                    if (!TokenMatches(query))
                    {
                        await Write(stream, 403, "{\"ok\":false,\"error\":\"cle\"}");
                        return;
                    }

                    if (path == "/ping" && method == "GET")
                        await Write(stream, 200, "{\"ok\":true,\"backend\":\"sqlite\",\"path\":" + JsonSerializer.Serialize(dbPath, AppJson.Default.String) + "}");
                    else if (path == "/tablettes" && method == "GET")
                    {
                        discovery.Touch();
                        await Write(stream, 200, discovery.ToJson());
                    }
                    else if (path == "/snapshot" && method == "GET")
                        await Write(stream, 200, LoadSnapshot());
                    else if (path == "/snapshot" && method == "POST")
                    {
                        var (status, json) = SaveSnapshot(body);
                        await Write(stream, status, json);
                    }
                    else if (path == "/image" && method == "GET")
                    {
                        await ProxyIfixitImage(stream, query);
                    }
                    else if (path == "/apk/status" && method == "GET")
                    {
                        await Write(stream, 200, BuildApkStatusJson());
                    }
                    else if (path == "/apk/sync-github" && method == "POST")
                    {
                        var (status, json) = await SyncApkFromGithub();
                        await Write(stream, status, json);
                    }
                    else if (path == "/apk/upload" && method == "POST")
                    {
                        var (status, json) = SaveUploadedApk(body, QueryParam(query, "version"));
                        await Write(stream, status, json);
                    }
                    else if (path == "/apk/bytes" && method == "GET")
                    {
                        await StreamCachedApkBytes(stream);
                    }
                    else if (path == "/apk/lan/start" && method == "POST")
                    {
                        var (status, json) = StartApkLanServer();
                        await Write(stream, status, json);
                    }
                    else if (path == "/apk/lan/stop" && method == "POST")
                    {
                        apkServer.Stop();
                        await Write(stream, 200, BuildApkStatusJson());
                    }
                    else if (path == "/encyclopedie/statut" && method == "GET")
                    {
                        await Write(stream, 200, kiwix.BuildStatusJson());
                    }
                    else if (path == "/encyclopedie/rescan" && method == "POST")
                    {
                        await Write(stream, 200, kiwix.RescanAndRestart());
                    }
                    else if (path == "/encyclopedie/ouvrir-dossier" && method == "POST")
                    {
                        await Write(stream, 200, kiwix.OpenFolderJson());
                    }
                    else if (path == "/encyclopedie/recherche" && method == "GET")
                    {
                        string qParam = QueryParam(query, "q");
                        string catParam = QueryParam(query, "category");
                        await Write(stream, 200, await kiwix.SearchJsonAsync(qParam, catParam));
                    }
                    else if (path == "/encyclopedie/article" && method == "GET")
                    {
                        var (artStatus, artJson) = await kiwix.GetArticleJsonAsync(QueryParam(query, "zim"), QueryParam(query, "path"));
                        await Write(stream, artStatus, artJson);
                    }
                    else if (path == "/encyclopedie/media" && method == "GET")
                    {
                        var (ok, ct, bytes) = await kiwix.GetMediaAsync(QueryParam(query, "zim"), QueryParam(query, "path"));
                        if (ok) await WriteBytes(stream, 200, ct, bytes);
                        else await Write(stream, 404, "{\"ok\":false}");
                    }
                    else if (path == "/restarters/proxy" && method == "POST")
                    {
                        var (rStatus, rJson) = await ProxyRestartersApi(body);
                        await Write(stream, rStatus, rJson);
                    }
                    else if (path == "/public-media/list" && method == "GET")
                    {
                        await Write(stream, 200, publicMedia.BuildListJson());
                    }
                    else if (path == "/public-media/status" && method == "GET")
                    {
                        await Write(stream, 200, publicMedia.BuildStatusJson(QueryParam(query, "slot")));
                    }
                    else if (path == "/public-media/upload-init" && method == "POST")
                    {
                        long.TryParse(QueryParam(query, "totalSize"), System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out long totalSize);
                        var (uStatus, uJson) = publicMedia.InitUpload(QueryParam(query, "slot"), QueryParam(query, "fileName"), totalSize);
                        await Write(stream, uStatus, uJson);
                    }
                    else if (path == "/public-media/upload-chunk" && method == "POST")
                    {
                        long.TryParse(QueryParam(query, "offset"), System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out long offset);
                        var (cStatus, cJson) = publicMedia.AppendChunk(QueryParam(query, "slot"), QueryParam(query, "uploadId"), offset, body);
                        await Write(stream, cStatus, cJson);
                    }
                    else if (path == "/public-media/upload-finish" && method == "POST")
                    {
                        var (fStatus, fJson) = publicMedia.FinishUpload(QueryParam(query, "slot"), QueryParam(query, "uploadId"), QueryParam(query, "fileName"));
                        await Write(stream, fStatus, fJson);
                    }
                    else if (path == "/public-media/delete" && method == "POST")
                    {
                        var (dStatus, dJson) = publicMedia.DeleteSlot(QueryParam(query, "slot"));
                        await Write(stream, dStatus, dJson);
                    }
                    else if (path == "/public-media/stream" && (method == "GET" || method == "HEAD"))
                    {
                        await publicMedia.StreamSlotAsync(stream, QueryParam(query, "slot"), headers, method == "HEAD");
                    }
                    else if (path == "/system/status" && method == "GET")
                    {
                        await Write(stream, 200, await system.BuildStatusJsonAsync());
                    }
                    else if (path == "/system/wifi/scan" && method == "GET")
                    {
                        await Write(stream, 200, await system.ScanWifiJsonAsync());
                    }
                    else if (path == "/system/wifi/connect" && method == "POST")
                    {
                        var (sStatus, sJson) = await system.ConnectWifiAsync(body);
                        await Write(stream, sStatus, sJson);
                    }
                    else if (path == "/system/wifi/disconnect" && method == "POST")
                    {
                        var (sStatus, sJson) = await system.DisconnectWifiAsync(body);
                        await Write(stream, sStatus, sJson);
                    }
                    else if (path == "/system/audio/volume" && method == "POST")
                    {
                        var (sStatus, sJson) = await system.SetAudioAsync(body);
                        await Write(stream, sStatus, sJson);
                    }
                    else if (path == "/system/displays/apply" && method == "POST")
                    {
                        var (sStatus, sJson) = await system.ApplyDisplayModeAsync(body);
                        await Write(stream, sStatus, sJson);
                    }
                    else if (path == "/system/power" && method == "POST")
                    {
                        var (sStatus, sJson) = system.SchedulePowerAction(body);
                        await Write(stream, sStatus, sJson);
                    }
                    else if (path == "/system/update/status" && method == "GET")
                    {
                        await Write(stream, 200, await system.BuildUpdateStatusJsonAsync());
                    }
                    else if (path == "/system/update/trigger" && method == "POST")
                    {
                        var (uStatus, uJson) = await system.TriggerUpdateAsync(body);
                        await Write(stream, uStatus, uJson);
                    }
                    else if (path == "/system/activity" && method == "POST")
                    {
                        var (aStatus, aJson) = system.ReportSessionActivity(body);
                        await Write(stream, aStatus, aJson);
                    }
                    else
                        await Write(stream, 404, "{\"ok\":false}");
                }
                catch
                {
                    // Connexion interrompue : la page réessaiera
                }
            }
        }

        string ResolveCompanionToken()
        {
            if (persistToken)
            {
                string tokenPath = Path.Combine(appDataDir, "companion-token.txt");
                try
                {
                    if (File.Exists(tokenPath))
                    {
                        string saved = File.ReadAllText(tokenPath).Trim().ToLowerInvariant();
                        if (saved.Length == 32 && IsHexString(saved)) return saved;
                    }
                }
                catch { }

                string fresh = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
                try
                {
                    string tmp = tokenPath + ".tmp";
                    File.WriteAllText(tmp, fresh, new UTF8Encoding(false));
                    if (OperatingSystem.IsLinux())
                    {
                        File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                    }
                    File.Move(tmp, tokenPath, true);
                }
                catch { }
                return fresh;
            }
            return Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        }

        static bool IsHexString(string value)
        {
            foreach (char c in value)
            {
                bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
                if (!ok) return false;
            }
            return true;
        }

        bool TokenMatches(string query)
        {
            foreach (var part in query.Split('&'))
            {
                if (part.StartsWith("cle=", StringComparison.Ordinal))
                {
                    var given = Encoding.UTF8.GetBytes(Uri.UnescapeDataString(part.Substring(4)));
                    var expected = Encoding.UTF8.GetBytes(Token);
                    return CryptographicOperations.FixedTimeEquals(given, expected);
                }
            }
            return false;
        }

        static async Task<(string, string, Dictionary<string, string>, byte[])> ReadRequest(NetworkStream stream)
        {
            var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int headerEnd = -1;
            while (headerEnd < 0)
            {
                int n = await stream.ReadAsync(chunk, 0, chunk.Length);
                if (n <= 0) return (null, null, null, null);
                buffer.Write(chunk, 0, n);
                headerEnd = IndexOfHeaderEnd(buffer.GetBuffer(), (int)buffer.Length);
                if (buffer.Length > 65536 && headerEnd < 0) return (null, null, null, null);
            }
            var raw = buffer.GetBuffer();
            string head = Encoding.ASCII.GetString(raw, 0, headerEnd);
            var lines = head.Split("\r\n");
            var first = lines[0].Split(' ');
            if (first.Length < 2) return (null, null, null, null);
            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                int c = lines[i].IndexOf(':');
                if (c > 0) headers[lines[i].Substring(0, c).Trim()] = lines[i].Substring(c + 1).Trim();
            }
            int length = 0;
            if (headers.TryGetValue("Content-Length", out var cl)) int.TryParse(cl, out length);
            if (length < 0 || length > MaxBodyBytes) return (null, null, null, null);
            var body = new byte[length];
            int already = (int)buffer.Length - (headerEnd + 4);
            Array.Copy(raw, headerEnd + 4, body, 0, Math.Min(already, length));
            int read = Math.Min(already, length);
            while (read < length)
            {
                int n = await stream.ReadAsync(body, read, length - read);
                if (n <= 0) break;
                read += n;
            }
            return (first[0], first[1], headers, body);
        }

        static int IndexOfHeaderEnd(byte[] b, int len)
        {
            for (int i = 3; i < len; i++)
                if (b[i - 3] == '\r' && b[i - 2] == '\n' && b[i - 1] == '\r' && b[i] == '\n') return i - 3;
            return -1;
        }

        static async Task Write(NetworkStream stream, int status, string json)
        {
            var body = Encoding.UTF8.GetBytes(json);
            await WriteBytes(stream, status, "application/json; charset=utf-8", body);
        }

        static async Task WriteBytes(NetworkStream stream, int status, string contentType, byte[] body)
        {
            string reason = status == 200 ? "OK" : status == 204 ? "No Content" : "Error";
            var head =
                $"HTTP/1.1 {status} {reason}\r\n" +
                $"Content-Type: {contentType}\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n" +
                "Access-Control-Allow-Headers: Content-Type, Range\r\n" +
                "Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n" +
                "Access-Control-Allow-Private-Network: true\r\n" +
                "Cache-Control: no-store\r\n" +
                $"Content-Length: {body.Length}\r\n" +
                "Connection: close\r\n\r\n";
            var h = Encoding.ASCII.GetBytes(head);
            await stream.WriteAsync(h, 0, h.Length);
            await stream.WriteAsync(body, 0, body.Length);
        }

        // Relais local sécurisé pour compresser les miniatures iFixit sur le Laptop sans contrainte CORS
        static async Task ProxyIfixitImage(NetworkStream stream, string query)
        {
            string imageUrl = null;
            foreach (var part in query.Split('&'))
            {
                if (part.StartsWith("url=", StringComparison.Ordinal))
                {
                    imageUrl = Uri.UnescapeDataString(part.Substring(4));
                    break;
                }
            }

            if (string.IsNullOrWhiteSpace(imageUrl) || !Uri.TryCreate(imageUrl, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            {
                await Write(stream, 400, "{\"ok\":false,\"error\":\"url\"}");
                return;
            }

            string host = uri.Host.ToLowerInvariant();
            if (host != "guide-images.cdn.ifixit.com" && host != "fr.ifixit.com" && host != "www.ifixit.com")
            {
                await Write(stream, 400, "{\"ok\":false,\"error\":\"host\"}");
                return;
            }

            try
            {
                using var resp = await ImageHttpClient.GetAsync(uri);
                if (!resp.IsSuccessStatusCode)
                {
                    await Write(stream, 502, "{\"ok\":false,\"error\":\"upstream\"}");
                    return;
                }
                var bytes = await resp.Content.ReadAsByteArrayAsync();
                if (bytes.Length == 0 || bytes.Length > MaxImageBytes)
                {
                    await Write(stream, 413, "{\"ok\":false,\"error\":\"size\"}");
                    return;
                }
                string contentType = resp.Content.Headers.ContentType?.MediaType ?? "image/jpeg";
                if (!contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)) contentType = "image/jpeg";
                await WriteBytes(stream, 200, contentType, bytes);
            }
            catch
            {
                await Write(stream, 502, "{\"ok\":false,\"error\":\"fetch\"}");
            }
        }

        // Remplace tout le contenu par l'état envoyé par la page, en une seule transaction
        (int, string) SaveSnapshot(byte[] body)
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (!root.TryGetProperty("tables", out var tables) || tables.ValueKind != JsonValueKind.Object)
                return (400, "{\"ok\":false,\"error\":\"format\"}");
            bool allowEmpty = root.TryGetProperty("allowEmpty", out var ae) && ae.ValueKind == JsonValueKind.True;
            long savedAt = root.TryGetProperty("savedAt", out var sa) && sa.TryGetInt64(out var v) ? v : 0;

            int incomingEvents = tables.TryGetProperty("events", out var ev) && ev.ValueKind == JsonValueKind.Array ? ev.GetArrayLength() : 0;

            lock (dbLock)
            {
                using var c = Open();
                // Une page dont la base a été effacée ne doit jamais écraser une sauvegarde qui contient des activités
                if (incomingEvents == 0 && !allowEmpty)
                {
                    using var count = c.CreateCommand();
                    count.CommandText = "SELECT COUNT(*) FROM records WHERE tbl = 'events'";
                    if (Convert.ToInt64(count.ExecuteScalar()) > 0)
                        return (409, "{\"ok\":false,\"error\":\"vide\"}");
                }

                using var tx = c.BeginTransaction();
                using (var del = c.CreateCommand())
                {
                    del.Transaction = tx;
                    del.CommandText = "DELETE FROM records";
                    del.ExecuteNonQuery();
                }
                using var ins = c.CreateCommand();
                ins.Transaction = tx;
                ins.CommandText = "INSERT OR REPLACE INTO records (tbl, id, event_id, json) VALUES ($t, $id, $e, $j)";
                var pt = ins.Parameters.Add("$t", SqliteType.Text);
                var pid = ins.Parameters.Add("$id", SqliteType.Text);
                var pe = ins.Parameters.Add("$e", SqliteType.Text);
                var pj = ins.Parameters.Add("$j", SqliteType.Text);
                int rows = 0;
                foreach (var table in Tables)
                {
                    if (!tables.TryGetProperty(table, out var arr) || arr.ValueKind != JsonValueKind.Array) continue;
                    foreach (var row in arr.EnumerateArray())
                    {
                        if (row.ValueKind != JsonValueKind.Object || !row.TryGetProperty("id", out var idEl)) continue;
                        pt.Value = table;
                        pid.Value = idEl.ValueKind == JsonValueKind.String ? idEl.GetString() : idEl.GetRawText();
                        pe.Value = table == "events"
                            ? pid.Value
                            : row.TryGetProperty("eventId", out var e) && e.ValueKind == JsonValueKind.String ? e.GetString() : (object)DBNull.Value;
                        pj.Value = row.GetRawText();
                        ins.ExecuteNonQuery();
                        rows++;
                    }
                }
                using (var meta = c.CreateCommand())
                {
                    meta.Transaction = tx;
                    meta.CommandText = "INSERT OR REPLACE INTO meta (key, value) VALUES ('savedAt', $v)";
                    meta.Parameters.AddWithValue("$v", savedAt.ToString());
                    meta.ExecuteNonQuery();
                }
                tx.Commit();
                return (200, "{\"ok\":true,\"rows\":" + rows + "}");
            }
        }

        string LoadSnapshot()
        {
            lock (dbLock)
            {
                using var c = Open();
                var sb = new StringBuilder("{\"savedAt\":");
                using (var meta = c.CreateCommand())
                {
                    meta.CommandText = "SELECT value FROM meta WHERE key = 'savedAt'";
                    var savedAt = meta.ExecuteScalar() as string;
                    sb.Append(long.TryParse(savedAt, out var s) ? s : 0);
                }
                sb.Append(",\"tables\":{");
                for (int i = 0; i < Tables.Length; i++)
                {
                    if (i > 0) sb.Append(',');
                    sb.Append('"').Append(Tables[i]).Append("\":[");
                    using var cmd = c.CreateCommand();
                    cmd.CommandText = "SELECT json FROM records WHERE tbl = $t";
                    cmd.Parameters.AddWithValue("$t", Tables[i]);
                    using var r = cmd.ExecuteReader();
                    bool first = true;
                    while (r.Read())
                    {
                        if (!first) sb.Append(',');
                        sb.Append(r.GetString(0));
                        first = false;
                    }
                    sb.Append(']');
                }
                sb.Append("}}");
                return sb.ToString();
            }
        }

        static string QueryParam(string query, string name)
        {
            foreach (var part in query.Split('&'))
            {
                if (part.StartsWith(name + "=", StringComparison.Ordinal))
                    return Uri.UnescapeDataString(part.Substring(name.Length + 1));
            }
            return "";
        }

        string CachedApkPath => Path.Combine(apkCacheDir, "latest.apk");
        string CachedMetaPath => Path.Combine(apkCacheDir, "meta.json");

        static int VersionCodeFromVersion(string version)
        {
            if (string.IsNullOrWhiteSpace(version)) return 0;
            var parts = version.Trim().TrimStart('v', 'V').Split('.');
            if (parts.Length != 3) return 0;
            if (!int.TryParse(parts[0], out int maj) || !int.TryParse(parts[1], out int min) || !int.TryParse(parts[2], out int pat))
                return 0;
            return maj * 10000 + min * 100 + pat;
        }

        static string ComputeSha256Hex(byte[] bytes)
        {
            return Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        }

        void SaveApkFiles(byte[] apkBytes, string version)
        {
            string cleanVer = (version ?? "").Trim().TrimStart('v', 'V');
            int vCode = VersionCodeFromVersion(cleanVer);
            string sha = ComputeSha256Hex(apkBytes);
            long updatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

            lock (apkLock)
            {
                Directory.CreateDirectory(apkCacheDir);
                string tmpApk = CachedApkPath + ".tmp";
                File.WriteAllBytes(tmpApk, apkBytes);
                File.Move(tmpApk, CachedApkPath, true);

                using var ms = new MemoryStream();
                using (var w = new Utf8JsonWriter(ms))
                {
                    w.WriteStartObject();
                    w.WriteString("version", cleanVer);
                    w.WriteNumber("versionCode", vCode);
                    w.WriteString("sha256", sha);
                    w.WriteNumber("size", apkBytes.Length);
                    w.WriteNumber("updatedAt", updatedAt);
                    w.WriteEndObject();
                }
                File.WriteAllBytes(CachedMetaPath, ms.ToArray());
                if (apkServer.IsRunning) apkServer.UpdateMetadata(CachedApkPath, cleanVer, apkBytes.Length);
            }
        }

        (string version, int versionCode, string sha256, long size, long updatedAt)? ReadCachedApkMeta()
        {
            lock (apkLock)
            {
                if (!File.Exists(CachedApkPath) || !File.Exists(CachedMetaPath)) return null;
                try
                {
                    using var doc = JsonDocument.Parse(File.ReadAllBytes(CachedMetaPath));
                    var root = doc.RootElement;
                    string ver = root.TryGetProperty("version", out var v) ? (v.GetString() ?? "") : "";
                    int vc = root.TryGetProperty("versionCode", out var c) && c.TryGetInt32(out var ci) ? ci : 0;
                    string sha = root.TryGetProperty("sha256", out var s) ? (s.GetString() ?? "") : "";
                    long sz = root.TryGetProperty("size", out var z) && z.TryGetInt64(out var zi) ? zi : new FileInfo(CachedApkPath).Length;
                    long up = root.TryGetProperty("updatedAt", out var u) && u.TryGetInt64(out var ui) ? ui : 0;
                    return (ver, vc, sha, sz, up);
                }
                catch { return null; }
            }
        }

        string BuildApkStatusJson()
        {
            var meta = ReadCachedApkMeta();
            bool running = apkServer.IsRunning;
            int lanPort = apkServer.Port;
            var nets = TabletDiscovery.FindNetworks(true);

            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                if (meta.HasValue)
                {
                    w.WriteStartObject("cached");
                    w.WriteString("version", meta.Value.version);
                    w.WriteNumber("versionCode", meta.Value.versionCode);
                    w.WriteString("sha256", meta.Value.sha256);
                    w.WriteNumber("size", meta.Value.size);
                    w.WriteNumber("updatedAt", meta.Value.updatedAt);
                    w.WriteEndObject();
                }
                else
                {
                    w.WriteNull("cached");
                }
                w.WriteStartObject("lan");
                w.WriteBoolean("running", running);
                w.WriteNumber("port", lanPort);
                w.WriteStartArray("urls");
                if (running && lanPort > 0)
                {
                    foreach (var n in nets)
                    {
                        w.WriteStartObject();
                        w.WriteString("nom", n.Name);
                        w.WriteString("adresse", n.Address);
                        w.WriteString("url", $"http://{n.Address}:{lanPort}/");
                        w.WriteEndObject();
                    }
                }
                w.WriteEndArray();
                w.WriteEndObject();
                w.WriteEndObject();
            }
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        (int, string) SaveUploadedApk(byte[] body, string version)
        {
            if (body == null || body.Length < 4 || body[0] != 0x50 || body[1] != 0x4b)
                return (400, "{\"ok\":false,\"error\":\"Ce fichier n'est pas un APK valide.\"}");
            if (VersionCodeFromVersion(version) <= 0)
                return (400, "{\"ok\":false,\"error\":\"Version attendue (ex. 1.9.0).\"}");
            SaveApkFiles(body, version);
            return (200, BuildApkStatusJson());
        }

        async Task<(int, string)> SyncApkFromGithub()
        {
            try
            {
                using var relResp = await GithubHttpClient.GetAsync(GithubLatestReleaseApi);
                if (!relResp.IsSuccessStatusCode)
                    return (502, "{\"ok\":false,\"error\":\"Impossible de joindre GitHub Releases.\"}");

                using var relDoc = JsonDocument.Parse(await relResp.Content.ReadAsByteArrayAsync());
                var root = relDoc.RootElement;
                string tag = root.TryGetProperty("tag_name", out var t) ? (t.GetString() ?? "") : "";
                string version = tag.TrimStart('v', 'V');
                if (VersionCodeFromVersion(version) <= 0)
                    return (502, "{\"ok\":false,\"error\":\"Version Release invalide.\"}");

                string apkUrl = null, sumsUrl = null;
                if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
                {
                    foreach (var asset in assets.EnumerateArray())
                    {
                        string name = asset.TryGetProperty("name", out var n) ? (n.GetString() ?? "") : "";
                        string dl = asset.TryGetProperty("browser_download_url", out var u) ? (u.GetString() ?? "") : "";
                        if (name == ApkAssetName) apkUrl = dl;
                        else if (name == "SHA256SUMS.txt") sumsUrl = dl;
                    }
                }
                if (string.IsNullOrEmpty(apkUrl))
                    return (404, "{\"ok\":false,\"error\":\"Aucun APK dans la dernière Release GitHub.\"}");

                var existing = ReadCachedApkMeta();
                if (existing.HasValue && existing.Value.version == version)
                    return (200, BuildApkStatusJson());

                var apkTask = GithubHttpClient.GetByteArrayAsync(apkUrl);
                var sumsTask = !string.IsNullOrEmpty(sumsUrl) ? GithubHttpClient.GetStringAsync(sumsUrl) : Task.FromResult<string>(null);
                await Task.WhenAll(apkTask, sumsTask);

                byte[] apkBytes = apkTask.Result;
                if (apkBytes.Length < 4 || apkBytes[0] != 0x50 || apkBytes[1] != 0x4b)
                    return (502, "{\"ok\":false,\"error\":\"APK téléchargé invalide.\"}");

                string sumsText = sumsTask.Result;
                if (!string.IsNullOrEmpty(sumsText))
                {
                    string expectedSha = null;
                    foreach (var line in sumsText.Split('\n'))
                    {
                        var trimmed = line.Trim();
                        int sp = trimmed.IndexOf(' ');
                        if (sp == 64 && trimmed.Substring(64).Trim().TrimStart('*') == ApkAssetName)
                        {
                            expectedSha = trimmed.Substring(0, 64).ToLowerInvariant();
                            break;
                        }
                    }
                    if (!string.IsNullOrEmpty(expectedSha) && ComputeSha256Hex(apkBytes) != expectedSha)
                        return (502, "{\"ok\":false,\"error\":\"Empreinte SHA-256 invalide.\"}");
                }

                SaveApkFiles(apkBytes, version);
                return (200, BuildApkStatusJson());
            }
            catch (Exception ex)
            {
                return (502, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        async Task StreamCachedApkBytes(NetworkStream stream)
        {
            string path;
            lock (apkLock) path = File.Exists(CachedApkPath) ? CachedApkPath : null;
            if (path == null)
            {
                await Write(stream, 404, "{\"ok\":false,\"error\":\"Aucun APK en cache.\"}");
                return;
            }
            byte[] bytes = File.ReadAllBytes(path);
            await WriteBytes(stream, 200, "application/vnd.android.package-archive", bytes);
        }

        (int, string) StartApkLanServer()
        {
            var meta = ReadCachedApkMeta();
            if (!meta.HasValue)
                return (404, "{\"ok\":false,\"error\":\"Téléchargez ou choisissez un APK d'abord.\"}");
            apkServer.Start(CachedApkPath, meta.Value.version, meta.Value.size);
            return (200, BuildApkStatusJson());
        }

        // Relais sécurisé vers l'API Restarters.net v2 (évite les blocages CORS en écriture POST/PATCH depuis le navigateur)
        static async Task<(int, string)> ProxyRestartersApi(byte[] body)
        {
            try
            {
                if (body == null || body.Length == 0)
                    return (400, "{\"ok\":false,\"error\":\"Corps JSON requis.\"}");

                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                string method = root.TryGetProperty("method", out var mEl) ? (mEl.GetString() ?? "").Trim().ToUpperInvariant() : "";
                string apiPath = root.TryGetProperty("path", out var pEl) ? (pEl.GetString() ?? "").Trim() : "";
                string apiToken = root.TryGetProperty("apiToken", out var tEl) ? (tEl.GetString() ?? "").Trim() : "";

                if (method != "GET" && method != "POST" && method != "PATCH" && method != "DELETE")
                    return (400, "{\"ok\":false,\"error\":\"Méthode HTTP non autorisée.\"}");

                if (string.IsNullOrEmpty(apiPath) ||
                    !apiPath.StartsWith("/api/v2/", StringComparison.Ordinal) ||
                    apiPath.Contains("..") ||
                    apiPath.Contains("://") ||
                    apiPath.IndexOfAny(new[] { '?', '#', '\r', '\n' }) >= 0)
                {
                    return (400, "{\"ok\":false,\"error\":\"Chemin Restarters.net non autorisé.\"}");
                }

                foreach (char ch in apiPath)
                {
                    if (char.IsControl(ch))
                        return (400, "{\"ok\":false,\"error\":\"Chemin invalide.\"}");
                }

                string targetUrl = "https://restarters.net" + apiPath;
                if (!string.IsNullOrWhiteSpace(apiToken))
                    targetUrl += "?api_token=" + Uri.EscapeDataString(apiToken);

                using var req = new HttpRequestMessage(new HttpMethod(method), targetUrl);
                req.Headers.Accept.ParseAdd("application/json");

                if ((method == "POST" || method == "PATCH") &&
                    root.TryGetProperty("formFields", out var fieldsEl) &&
                    fieldsEl.ValueKind == JsonValueKind.Object)
                {
                    var multipart = new MultipartFormDataContent();
                    foreach (var prop in fieldsEl.EnumerateObject())
                    {
                        string val = prop.Value.ValueKind == JsonValueKind.String
                            ? (prop.Value.GetString() ?? "")
                            : prop.Value.ToString();
                        if (!string.IsNullOrWhiteSpace(val))
                            multipart.Add(new StringContent(val, Encoding.UTF8), prop.Name);
                    }
                    req.Content = multipart;
                }

                using var resp = await RestartersHttpClient.SendAsync(req);
                int statusCode = (int)resp.StatusCode;
                string rawBody = await resp.Content.ReadAsStringAsync();

                using var ms = new MemoryStream();
                using (var w = new Utf8JsonWriter(ms))
                {
                    w.WriteStartObject();
                    w.WriteBoolean("ok", resp.IsSuccessStatusCode);
                    w.WriteNumber("status", statusCode);
                    bool wroteJsonData = false;
                    if (!string.IsNullOrWhiteSpace(rawBody))
                    {
                        try
                        {
                            using var remoteDoc = JsonDocument.Parse(rawBody);
                            w.WritePropertyName("data");
                            remoteDoc.RootElement.WriteTo(w);
                            wroteJsonData = true;
                        }
                        catch
                        {
                            // Réponse distante non JSON
                        }
                    }
                    if (!wroteJsonData)
                        w.WriteNull("data");

                    if (!resp.IsSuccessStatusCode)
                    {
                        string errMsg = $"Erreur Restarters.net (HTTP {statusCode})";
                        if (!string.IsNullOrWhiteSpace(rawBody))
                        {
                            try
                            {
                                using var errDoc = JsonDocument.Parse(rawBody);
                                if (errDoc.RootElement.TryGetProperty("message", out var msgEl) &&
                                    msgEl.ValueKind == JsonValueKind.String &&
                                    !string.IsNullOrWhiteSpace(msgEl.GetString()))
                                {
                                    errMsg = msgEl.GetString();
                                }
                            }
                            catch
                            {
                                // Conserver le message générique
                            }
                        }
                        w.WriteString("error", errMsg);
                    }
                    w.WriteEndObject();
                }
                return (resp.IsSuccessStatusCode ? 200 : statusCode, Encoding.UTF8.GetString(ms.ToArray()));
            }
            catch (Exception ex)
            {
                return (502, "{\"ok\":false,\"status\":502,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public void Dispose()
        {
            try { listener?.Stop(); } catch { }
            publicMedia.Dispose();
            kiwix.Dispose();
            apkServer.Dispose();
            discovery.Dispose();
        }
    }

    [System.Text.Json.Serialization.JsonSerializable(typeof(string))]
    partial class AppJson : System.Text.Json.Serialization.JsonSerializerContext { }
}
