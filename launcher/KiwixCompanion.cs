using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace InsertechEvenements
{
    sealed class ZimArchiveItem
    {
        public string Id;
        public string FilePath;
        public string FileName;
        public string Name;
        public string Category;
        public string Lang;
        public long SizeBytes;
    }

    // Gestionnaire local de kiwix-serve et des archives .zim hors-ligne (sur le PC hôte uniquement).
    // Écoute uniquement sur 127.0.0.1 : les tablettes interrogent ce compagnon via le relais LAN chiffré.
    sealed class KiwixCompanion : IDisposable
    {
        static readonly HttpClient LocalHttp = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };

        readonly string encyclopedieDir;
        readonly string toolsDir;
        readonly object syncLock = new object();

        string enginePath = "";
        Process kiwixProcess;
        int kiwixPort;
        string lastError = "";
        List<ZimArchiveItem> archives = new List<ZimArchiveItem>();

        public KiwixCompanion(string appDataDir)
        {
            encyclopedieDir = Path.Combine(appDataDir, "encyclopedie");
            toolsDir = Path.Combine(appDataDir, "outils");
        }

        public void Start()
        {
            try { Directory.CreateDirectory(encyclopedieDir); } catch { }
            RescanAndRestart();
        }

        public string BuildStatusJson()
        {
            lock (syncLock)
            {
                bool running = kiwixProcess != null && !kiwixProcess.HasExited && kiwixPort > 0;
                using var ms = new MemoryStream();
                using (var w = new Utf8JsonWriter(ms))
                {
                    w.WriteStartObject();
                    w.WriteBoolean("engineAvailable", !string.IsNullOrEmpty(enginePath));
                    w.WriteBoolean("running", running);
                    w.WriteString("dir", encyclopedieDir);
                    if (!string.IsNullOrEmpty(lastError)) w.WriteString("error", lastError);
                    w.WriteStartArray("archives");
                    foreach (var a in archives)
                    {
                        w.WriteStartObject();
                        w.WriteString("id", a.Id);
                        w.WriteString("fileName", a.FileName);
                        w.WriteString("name", a.Name);
                        w.WriteString("category", a.Category);
                        w.WriteString("lang", a.Lang);
                        w.WriteNumber("sizeBytes", a.SizeBytes);
                        w.WriteEndObject();
                    }
                    w.WriteEndArray();
                    w.WriteEndObject();
                }
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        public string RescanAndRestart()
        {
            lock (syncLock)
            {
                StopKiwixLocked();
                enginePath = FindKiwixServeBinary();
                archives = ScanZimFiles();
                lastError = "";

                if (archives.Count == 0)
                {
                    return BuildStatusJson();
                }

                if (string.IsNullOrEmpty(enginePath))
                {
                    lastError = "Binaire kiwix-serve introuvable à côté de l'application ou dans le PATH.";
                    return BuildStatusJson();
                }

                try
                {
                    int port = AllocateFreeLoopbackPort();
                    var psi = new ProcessStartInfo
                    {
                        FileName = enginePath,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = false,
                        RedirectStandardError = false
                    };
                    psi.ArgumentList.Add("--address=127.0.0.1");
                    psi.ArgumentList.Add("--port=" + port);
                    psi.ArgumentList.Add("--threads=4");
                    foreach (var a in archives)
                    {
                        psi.ArgumentList.Add(a.FilePath);
                    }

                    kiwixProcess = Process.Start(psi);
                    kiwixPort = port;
                }
                catch (Exception ex)
                {
                    lastError = "Impossible de démarrer kiwix-serve : " + ex.Message;
                    kiwixPort = 0;
                    kiwixProcess = null;
                }

                return BuildStatusJson();
            }
        }

        public string OpenFolderJson()
        {
            try
            {
                Directory.CreateDirectory(encyclopedieDir);
                if (OperatingSystem.IsWindows())
                {
                    Process.Start(new ProcessStartInfo("explorer.exe", encyclopedieDir) { UseShellExecute = true });
                }
                else
                {
                    Process.Start(new ProcessStartInfo("xdg-open", encyclopedieDir) { UseShellExecute = false });
                }
                return "{\"ok\":true,\"dir\":" + JsonSerializer.Serialize(encyclopedieDir, AppJson.Default.String) + "}";
            }
            catch (Exception ex)
            {
                return "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}";
            }
        }

        public async Task<string> SearchJsonAsync(string query, string categoryFilter)
        {
            int port;
            List<ZimArchiveItem> snapshot;
            lock (syncLock)
            {
                if (kiwixProcess == null || kiwixProcess.HasExited || kiwixPort <= 0 || string.IsNullOrWhiteSpace(query))
                {
                    return "{\"hits\":[]}";
                }
                port = kiwixPort;
                snapshot = new List<ZimArchiveItem>(archives);
            }

            var targetArchives = new List<ZimArchiveItem>();
            foreach (var a in snapshot)
            {
                if (string.IsNullOrEmpty(categoryFilter) || categoryFilter == "all" || a.Category == categoryFilter)
                {
                    targetArchives.Add(a);
                }
            }
            if (targetArchives.Count == 0) return "{\"hits\":[]}";

            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteStartArray("hits");

                int totalHits = 0;
                foreach (var arch in targetArchives)
                {
                    if (totalHits >= 20) break;
                    try
                    {
                        string suggestUrl = "http://127.0.0.1:" + port + "/suggest?content=" +
                                            Uri.EscapeDataString(arch.Id) + "&term=" +
                                            Uri.EscapeDataString(query.Trim());
                        using var resp = await LocalHttp.GetAsync(suggestUrl);
                        if (resp.IsSuccessStatusCode)
                        {
                            string jsonText = await resp.Content.ReadAsStringAsync();
                            using var doc = JsonDocument.Parse(jsonText);
                            if (doc.RootElement.ValueKind == JsonValueKind.Array)
                            {
                                foreach (var item in doc.RootElement.EnumerateArray())
                                {
                                    if (totalHits >= 20) break;
                                    string label = item.TryGetProperty("label", out var lEl) ? (lEl.GetString() ?? "") : "";
                                    string val = item.TryGetProperty("value", out var vEl) ? (vEl.GetString() ?? "") : "";
                                    string rawPath = item.TryGetProperty("path", out var pEl) ? (pEl.GetString() ?? "") : val;
                                    string cleanTitle = StripHtmlTags(label);
                                    if (string.IsNullOrWhiteSpace(cleanTitle) || string.IsNullOrWhiteSpace(rawPath)) continue;

                                    string normalizedPath = NormalizeArticlePath(arch.Id, rawPath);
                                    string key = arch.Id + ":" + normalizedPath;
                                    if (!seen.Add(key)) continue;

                                    w.WriteStartObject();
                                    w.WriteString("zimId", arch.Id);
                                    w.WriteString("path", normalizedPath);
                                    w.WriteString("title", cleanTitle);
                                    w.WriteString("snippet", "Archive locale : " + arch.Name);
                                    w.WriteString("category", arch.Category);
                                    w.WriteString("lang", arch.Lang);
                                    w.WriteString("archiveName", arch.Name);
                                    w.WriteEndObject();
                                    totalHits++;
                                }
                            }
                        }
                    }
                    catch { }

                    if (totalHits < 15)
                    {
                        try
                        {
                            string searchUrl = "http://127.0.0.1:" + port + "/search?content=" +
                                               Uri.EscapeDataString(arch.Id) + "&pattern=" +
                                               Uri.EscapeDataString(query.Trim()) + "&pageLength=10";
                            using var sResp = await LocalHttp.GetAsync(searchUrl);
                            if (sResp.IsSuccessStatusCode)
                            {
                                string html = await sResp.Content.ReadAsStringAsync();
                                foreach (Match m in SearchResultLinkRegex.Matches(html))
                                {
                                    if (totalHits >= 20) break;
                                    string rawHref = WebUtility.HtmlDecode(m.Groups[1].Value);
                                    string cleanTitle = StripHtmlTags(WebUtility.HtmlDecode(m.Groups[2].Value));
                                    if (string.IsNullOrWhiteSpace(cleanTitle)) continue;

                                    string normalizedPath = NormalizeArticlePath(arch.Id, rawHref);
                                    string key = arch.Id + ":" + normalizedPath;
                                    if (!seen.Add(key)) continue;

                                    w.WriteStartObject();
                                    w.WriteString("zimId", arch.Id);
                                    w.WriteString("path", normalizedPath);
                                    w.WriteString("title", cleanTitle);
                                    w.WriteString("snippet", "Extrait d'archive : " + arch.Name);
                                    w.WriteString("category", arch.Category);
                                    w.WriteString("lang", arch.Lang);
                                    w.WriteString("archiveName", arch.Name);
                                    w.WriteEndObject();
                                    totalHits++;
                                }
                            }
                        }
                        catch { }
                    }
                }

                w.WriteEndArray();
                w.WriteEndObject();
            }
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        public async Task<(int status, string json)> GetArticleJsonAsync(string zimId, string path)
        {
            ZimArchiveItem arch;
            int port;
            lock (syncLock)
            {
                if (kiwixProcess == null || kiwixProcess.HasExited || kiwixPort <= 0)
                    return (503, "{\"ok\":false,\"error\":\"Serveur Kiwix inactif.\"}");
                arch = archives.Find(a => string.Equals(a.Id, zimId, StringComparison.OrdinalIgnoreCase));
                if (arch == null) return (404, "{\"ok\":false,\"error\":\"Archive ZIM introuvable.\"}");
                port = kiwixPort;
            }

            string cleanPath = (path ?? "").TrimStart('/');
            if (cleanPath.Length == 0) cleanPath = "A/index";

            string html = null;
            string[] candidates =
            {
                "http://127.0.0.1:" + port + "/content/" + Uri.EscapeDataString(arch.Id) + "/" + EscapePathSegments(cleanPath),
                "http://127.0.0.1:" + port + "/" + Uri.EscapeDataString(arch.Id) + "/" + EscapePathSegments(cleanPath)
            };

            foreach (var url in candidates)
            {
                try
                {
                    using var resp = await LocalHttp.GetAsync(url);
                    if (resp.IsSuccessStatusCode)
                    {
                        html = await resp.Content.ReadAsStringAsync();
                        break;
                    }
                }
                catch { }
            }

            if (html == null)
            {
                return (404, "{\"ok\":false,\"error\":\"Article introuvable dans l'archive locale.\"}");
            }

            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                w.WriteString("zimId", arch.Id);
                w.WriteString("path", cleanPath);
                w.WriteString("category", arch.Category);
                w.WriteString("lang", arch.Lang);
                w.WriteString("archiveName", arch.Name);
                w.WriteString("html", html);
                w.WriteEndObject();
            }
            return (200, Encoding.UTF8.GetString(ms.ToArray()));
        }

        public async Task<(bool ok, string contentType, byte[] bytes)> GetMediaAsync(string zimId, string mediaPath)
        {
            ZimArchiveItem arch;
            int port;
            lock (syncLock)
            {
                if (kiwixProcess == null || kiwixProcess.HasExited || kiwixPort <= 0)
                    return (false, "", Array.Empty<byte>());
                arch = archives.Find(a => string.Equals(a.Id, zimId, StringComparison.OrdinalIgnoreCase));
                if (arch == null) return (false, "", Array.Empty<byte>());
                port = kiwixPort;
            }

            string cleanPath = (mediaPath ?? "").TrimStart('/');
            if (cleanPath.Length == 0) return (false, "", Array.Empty<byte>());

            string[] candidates =
            {
                "http://127.0.0.1:" + port + "/content/" + Uri.EscapeDataString(arch.Id) + "/" + EscapePathSegments(cleanPath),
                "http://127.0.0.1:" + port + "/" + Uri.EscapeDataString(arch.Id) + "/" + EscapePathSegments(cleanPath)
            };

            foreach (var url in candidates)
            {
                try
                {
                    using var resp = await LocalHttp.GetAsync(url);
                    if (!resp.IsSuccessStatusCode) continue;
                    string ct = resp.Content.Headers.ContentType?.MediaType ?? "application/octet-stream";
                    byte[] bytes = await resp.Content.ReadAsByteArrayAsync();
                    if (bytes.Length > 0 && bytes.Length <= 8 * 1024 * 1024)
                    {
                        return (true, ct, bytes);
                    }
                }
                catch { }
            }
            return (false, "", Array.Empty<byte>());
        }

        string FindKiwixServeBinary()
        {
            string exeName = OperatingSystem.IsWindows() ? "kiwix-serve.exe" : "kiwix-serve";
            string[] candidates =
            {
                Path.Combine(AppContext.BaseDirectory, exeName),
                Path.Combine(toolsDir, exeName)
            };
            foreach (var c in candidates)
            {
                if (File.Exists(c)) return c;
            }

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (var dir in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
            {
                try
                {
                    string candidate = Path.Combine(dir.Trim(), exeName);
                    if (File.Exists(candidate)) return candidate;
                }
                catch { }
            }
            return "";
        }

        List<ZimArchiveItem> ScanZimFiles()
        {
            var list = new List<ZimArchiveItem>();
            if (!Directory.Exists(encyclopedieDir)) return list;

            string[] files = Directory.GetFiles(encyclopedieDir, "*.zim", SearchOption.TopDirectoryOnly);
            Array.Sort(files, StringComparer.OrdinalIgnoreCase);

            foreach (var file in files)
            {
                try
                {
                    var fi = new FileInfo(file);
                    if (!fi.Exists || fi.Length == 0) continue;
                    string baseName = Path.GetFileNameWithoutExtension(fi.Name);
                    string lower = baseName.ToLowerInvariant();
                    string category = "autre";
                    if (lower.Contains("ifixit")) category = "ifixit";
                    else if (lower.Contains("ubuntu") || lower.Contains("arch") || lower.Contains("debian") || lower.Contains("wiki")) category = "docs_os";
                    else if (lower.Contains("superuser") || lower.Contains("askubuntu") || lower.Contains("stack")) category = "qa";

                    string lang = "multi";
                    if (lower.Contains("_fr") || lower.Contains("-fr")) lang = "fr";
                    else if (lower.Contains("_en") || lower.Contains("-en")) lang = "en";

                    list.Add(new ZimArchiveItem
                    {
                        Id = baseName,
                        FilePath = fi.FullName,
                        FileName = fi.Name,
                        Name = baseName.Replace('_', ' '),
                        Category = category,
                        Lang = lang,
                        SizeBytes = fi.Length
                    });
                }
                catch { }
            }
            return list;
        }

        static int AllocateFreeLoopbackPort()
        {
            var probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            int port = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            return port;
        }

        static string EscapePathSegments(string path)
        {
            var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < parts.Length; i++) parts[i] = Uri.EscapeDataString(parts[i]);
            return string.Join("/", parts);
        }

        static string NormalizeArticlePath(string zimId, string rawHref)
        {
            string p = (rawHref ?? "").Trim();
            string contentPrefix = "/content/" + zimId + "/";
            string rootPrefix = "/" + zimId + "/";
            if (p.StartsWith(contentPrefix, StringComparison.OrdinalIgnoreCase))
                p = p.Substring(contentPrefix.Length);
            else if (p.StartsWith(rootPrefix, StringComparison.OrdinalIgnoreCase))
                p = p.Substring(rootPrefix.Length);
            return p.TrimStart('/');
        }

        static readonly Regex SearchResultLinkRegex = new Regex(
            "<a[^>]+href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>",
            RegexOptions.IgnoreCase | RegexOptions.Singleline
        );

        static readonly Regex HtmlTagRegex = new Regex("<[^>]+>", RegexOptions.Singleline);

        static string StripHtmlTags(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            return HtmlTagRegex.Replace(raw, " ").Replace("  ", " ").Trim();
        }

        void StopKiwixLocked()
        {
            if (kiwixProcess != null)
            {
                try
                {
                    if (!kiwixProcess.HasExited) kiwixProcess.Kill(true);
                }
                catch { }
                try { kiwixProcess.Dispose(); } catch { }
                kiwixProcess = null;
            }
            kiwixPort = 0;
        }

        public void Dispose()
        {
            lock (syncLock) StopKiwixLocked();
        }
    }
}
