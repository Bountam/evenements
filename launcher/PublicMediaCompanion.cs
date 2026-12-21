using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace InsertechEvenements
{
    sealed class PublicMediaSlotMeta
    {
        public string Id = "";
        public string Title = "";
        public string FileName = "";
        public string StoredFileName = "";
        public string MimeType = "video/mp4";
        public long Size;
        public long OriginalSize;
        public double? DurationSec;
        public bool Optimized;
        public long UpdatedAt;
    }

    sealed class PublicMediaUploadSession
    {
        public string UploadId = "";
        public string Slot = "";
        public string FileName = "";
        public string TmpPath = "";
        public long TotalSize;
        public long ReceivedBytes;
        public long CreatedAt;
    }

    sealed class PublicMediaJobState
    {
        public string JobId = "";
        public string Slot = "";
        public string Status = "converting"; // converting | done | error
        public int ProgressPct;
        public string Error = "";
        public PublicMediaSlotMeta Meta;
        public Process ActiveProcess;
        public CancellationTokenSource Cts;
    }

    // Gestionnaire local des vidéos Écran Public sur PC (disque %LOCALAPPDATA%\InsertechEvenements\public-media).
    // Reçoit les vidéos par morceaux jusqu'à 3 Go, les optimise en MP4 1080p H.264 30 ips +faststart via ffmpeg,
    // puis les diffuse directement en streaming HTTP 206 Partial Content sans passer par IndexedDB.
    sealed class PublicMediaCompanion : IDisposable
    {
        public const long MaxUploadBytes = 3L * 1024 * 1024 * 1024; // 3 Go
        const long MaxOpenEndedRangeBytes = 4L * 1024 * 1024; // 4 Mo par tranche Range ouverte (évite les sockets Half-Open TCP)
        static readonly Regex DurationRegex = new Regex(
            @"Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)",
            RegexOptions.CultureInvariant
        );

        readonly string mediaDir;
        readonly string toolsDir;
        readonly object syncLock = new object();
        readonly Dictionary<string, PublicMediaSlotMeta> metas = new Dictionary<string, PublicMediaSlotMeta>();
        readonly Dictionary<string, PublicMediaUploadSession> activeUploads = new Dictionary<string, PublicMediaUploadSession>();
        readonly Dictionary<string, PublicMediaJobState> jobs = new Dictionary<string, PublicMediaJobState>();

        public PublicMediaCompanion(string appDataDir)
        {
            mediaDir = Path.Combine(appDataDir, "public-media");
            toolsDir = Path.Combine(appDataDir, "outils");
        }

        public void Start()
        {
            try { Directory.CreateDirectory(mediaDir); } catch { }
            LoadSavedMetadata();
        }

        static bool IsValidSlot(string slot) => slot == "video-1" || slot == "video-2";

        string MetaFilePath(string slot) => Path.Combine(mediaDir, slot + ".json");
        string UploadTmpPath(string slot) => Path.Combine(mediaDir, slot + ".upload.tmp");
        string TranscodeTmpPath(string slot) => Path.Combine(mediaDir, slot + ".transcode.tmp.mp4");

        void LoadSavedMetadata()
        {
            lock (syncLock)
            {
                foreach (var slot in new[] { "video-1", "video-2" })
                {
                    var meta = ReadMetaFromDisk(slot);
                    if (meta != null)
                    {
                        string videoPath = Path.Combine(mediaDir, meta.StoredFileName);
                        if (File.Exists(videoPath))
                        {
                            metas[slot] = meta;
                        }
                    }
                }
            }
        }

        PublicMediaSlotMeta ReadMetaFromDisk(string slot)
        {
            try
            {
                string path = MetaFilePath(slot);
                if (!File.Exists(path)) return null;
                using var doc = JsonDocument.Parse(File.ReadAllText(path, Encoding.UTF8));
                var r = doc.RootElement;
                string stored = r.TryGetProperty("storedFileName", out var sfEl) ? (sfEl.GetString() ?? "") : "";
                if (string.IsNullOrEmpty(stored) || stored.IndexOfAny(new[] { '/', '\\' }) >= 0) return null;
                double? dur = null;
                if (r.TryGetProperty("durationSec", out var dEl) && dEl.ValueKind == JsonValueKind.Number)
                {
                    dur = dEl.GetDouble();
                }
                return new PublicMediaSlotMeta
                {
                    Id = slot,
                    Title = r.TryGetProperty("title", out var tEl) ? (tEl.GetString() ?? slot) : slot,
                    FileName = r.TryGetProperty("fileName", out var fnEl) ? (fnEl.GetString() ?? stored) : stored,
                    StoredFileName = stored,
                    MimeType = r.TryGetProperty("mimeType", out var mtEl) ? (mtEl.GetString() ?? "video/mp4") : "video/mp4",
                    Size = r.TryGetProperty("size", out var szEl) && szEl.ValueKind == JsonValueKind.Number ? szEl.GetInt64() : 0,
                    OriginalSize = r.TryGetProperty("originalSize", out var osEl) && osEl.ValueKind == JsonValueKind.Number ? osEl.GetInt64() : 0,
                    DurationSec = dur,
                    Optimized = r.TryGetProperty("optimized", out var opEl) && opEl.ValueKind == JsonValueKind.True,
                    UpdatedAt = r.TryGetProperty("updatedAt", out var upEl) && upEl.ValueKind == JsonValueKind.Number ? upEl.GetInt64() : 0
                };
            }
            catch
            {
                return null;
            }
        }

        void SaveMetaToDisk(PublicMediaSlotMeta meta)
        {
            Directory.CreateDirectory(mediaDir);
            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                WriteMetaObject(w, meta);
            }
            string finalPath = MetaFilePath(meta.Id);
            string tmpPath = finalPath + ".tmp";
            File.WriteAllBytes(tmpPath, ms.ToArray());
            File.Move(tmpPath, finalPath, true);
        }

        static void WriteMetaObject(Utf8JsonWriter w, PublicMediaSlotMeta m)
        {
            w.WriteStartObject();
            w.WriteString("id", m.Id);
            w.WriteString("title", m.Title);
            w.WriteString("fileName", m.FileName);
            w.WriteString("storedFileName", m.StoredFileName);
            w.WriteString("mimeType", m.MimeType);
            w.WriteNumber("size", m.Size);
            w.WriteNumber("originalSize", m.OriginalSize);
            if (m.DurationSec.HasValue && double.IsFinite(m.DurationSec.Value))
                w.WriteNumber("durationSec", Math.Round(m.DurationSec.Value, 2));
            else
                w.WriteNull("durationSec");
            w.WriteBoolean("optimized", m.Optimized);
            w.WriteNumber("updatedAt", m.UpdatedAt);
            w.WriteEndObject();
        }

        static void WriteJobObject(Utf8JsonWriter w, PublicMediaJobState j)
        {
            w.WriteStartObject();
            w.WriteString("jobId", j.JobId);
            w.WriteString("slot", j.Slot);
            w.WriteString("status", j.Status);
            w.WriteNumber("progressPct", j.ProgressPct);
            if (!string.IsNullOrEmpty(j.Error)) w.WriteString("error", j.Error);
            else w.WriteNull("error");
            if (j.Meta != null)
            {
                w.WritePropertyName("meta");
                WriteMetaObject(w, j.Meta);
            }
            else
            {
                w.WriteNull("meta");
            }
            w.WriteEndObject();
        }

        public string BuildListJson()
        {
            bool hasFfmpeg = !string.IsNullOrEmpty(FindFfmpegBinary());
            lock (syncLock)
            {
                using var ms = new MemoryStream();
                using (var w = new Utf8JsonWriter(ms))
                {
                    w.WriteStartObject();
                    w.WriteBoolean("ok", true);
                    w.WriteBoolean("ffmpegAvailable", hasFfmpeg);
                    w.WritePropertyName("items");
                    w.WriteStartObject();
                    foreach (var slot in new[] { "video-1", "video-2" })
                    {
                        w.WritePropertyName(slot);
                        if (metas.TryGetValue(slot, out var meta) && File.Exists(Path.Combine(mediaDir, meta.StoredFileName)))
                            WriteMetaObject(w, meta);
                        else
                            w.WriteNullValue();
                    }
                    w.WriteEndObject();

                    w.WritePropertyName("jobs");
                    w.WriteStartObject();
                    foreach (var slot in new[] { "video-1", "video-2" })
                    {
                        w.WritePropertyName(slot);
                        if (jobs.TryGetValue(slot, out var job))
                            WriteJobObject(w, job);
                        else
                            w.WriteNullValue();
                    }
                    w.WriteEndObject();
                    w.WriteEndObject();
                }
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        public string BuildStatusJson(string slot)
        {
            if (!IsValidSlot(slot))
                return "{\"ok\":false,\"error\":\"Emplacement vidéo invalide.\"}";

            bool hasFfmpeg = !string.IsNullOrEmpty(FindFfmpegBinary());
            lock (syncLock)
            {
                using var ms = new MemoryStream();
                using (var w = new Utf8JsonWriter(ms))
                {
                    w.WriteStartObject();
                    w.WriteBoolean("ok", true);
                    w.WriteString("slot", slot);
                    w.WriteBoolean("ffmpegAvailable", hasFfmpeg);
                    w.WritePropertyName("job");
                    if (jobs.TryGetValue(slot, out var job))
                        WriteJobObject(w, job);
                    else
                        w.WriteNullValue();

                    w.WritePropertyName("meta");
                    if (metas.TryGetValue(slot, out var meta) && File.Exists(Path.Combine(mediaDir, meta.StoredFileName)))
                        WriteMetaObject(w, meta);
                    else
                        w.WriteNullValue();
                    w.WriteEndObject();
                }
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        public (int, string) InitUpload(string slot, string fileName, long totalSize)
        {
            if (!IsValidSlot(slot))
                return (400, "{\"ok\":false,\"error\":\"Emplacement vidéo invalide.\"}");
            if (totalSize <= 0 || totalSize > MaxUploadBytes)
                return (400, "{\"ok\":false,\"error\":\"La vidéo doit peser entre 1 octet et 3 Go.\"}");

            try
            {
                Directory.CreateDirectory(mediaDir);
                CancelSlotJobLockedWrapper(slot);

                string tmpPath = UploadTmpPath(slot);
                using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    fs.SetLength(0);
                }

                string uploadId = Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant();
                string safeName = string.IsNullOrWhiteSpace(fileName) ? slot + ".mp4" : Path.GetFileName(fileName.Trim());
                lock (syncLock)
                {
                    activeUploads[slot] = new PublicMediaUploadSession
                    {
                        UploadId = uploadId,
                        Slot = slot,
                        FileName = safeName,
                        TmpPath = tmpPath,
                        TotalSize = totalSize,
                        ReceivedBytes = 0,
                        CreatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                    };
                    jobs.Remove(slot);
                }
                return (200, "{\"ok\":true,\"uploadId\":" + JsonSerializer.Serialize(uploadId, AppJson.Default.String) + "}");
            }
            catch (Exception ex)
            {
                return (500, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public (int, string) AppendChunk(string slot, string uploadId, long offset, byte[] chunk)
        {
            if (!IsValidSlot(slot))
                return (400, "{\"ok\":false,\"error\":\"Emplacement vidéo invalide.\"}");
            if (string.IsNullOrEmpty(uploadId) || offset < 0)
                return (400, "{\"ok\":false,\"error\":\"Paramètres de morceau invalides.\"}");
            if (chunk == null) chunk = Array.Empty<byte>();
            if (offset + chunk.Length > MaxUploadBytes)
                return (400, "{\"ok\":false,\"error\":\"Taille maximale de 3 Go dépassée.\"}");

            PublicMediaUploadSession session;
            lock (syncLock)
            {
                if (!activeUploads.TryGetValue(slot, out session) || session.UploadId != uploadId)
                    return (409, "{\"ok\":false,\"error\":\"Session d'envoi expirée ou remplacée.\"}");
            }

            try
            {
                using (var fs = new FileStream(session.TmpPath, FileMode.OpenOrCreate, FileAccess.Write, FileShare.None))
                {
                    fs.Seek(offset, SeekOrigin.Begin);
                    fs.Write(chunk, 0, chunk.Length);
                }
                long newReceived;
                lock (syncLock)
                {
                    session.ReceivedBytes = Math.Max(session.ReceivedBytes, offset + chunk.Length);
                    newReceived = session.ReceivedBytes;
                }
                return (200, "{\"ok\":true,\"receivedBytes\":" + newReceived.ToString(CultureInfo.InvariantCulture) + "}");
            }
            catch (Exception ex)
            {
                return (500, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public (int, string) FinishUpload(string slot, string uploadId, string fileName)
        {
            if (!IsValidSlot(slot))
                return (400, "{\"ok\":false,\"error\":\"Emplacement vidéo invalide.\"}");

            PublicMediaUploadSession session;
            PublicMediaJobState job;
            lock (syncLock)
            {
                if (!activeUploads.TryGetValue(slot, out session) || session.UploadId != uploadId)
                    return (409, "{\"ok\":false,\"error\":\"Session d'envoi introuvable.\"}");
                activeUploads.Remove(slot);

                if (!string.IsNullOrWhiteSpace(fileName))
                    session.FileName = Path.GetFileName(fileName.Trim());

                if (!File.Exists(session.TmpPath))
                    return (400, "{\"ok\":false,\"error\":\"Fichier temporaire manquant.\"}");

                job = new PublicMediaJobState
                {
                    JobId = Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant(),
                    Slot = slot,
                    Status = "converting",
                    ProgressPct = 0,
                    Cts = new CancellationTokenSource()
                };
                jobs[slot] = job;
            }

            _ = Task.Run(() => RunConversionJob(session, job));

            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                w.WritePropertyName("job");
                WriteJobObject(w, job);
                w.WriteEndObject();
            }
            return (200, Encoding.UTF8.GetString(ms.ToArray()));
        }

        void RunConversionJob(PublicMediaUploadSession session, PublicMediaJobState job)
        {
            string slot = session.Slot;
            string inputPath = session.TmpPath;
            string outputTmpPath = TranscodeTmpPath(slot);
            var ct = job.Cts.Token;

            try
            {
                long originalSize = File.Exists(inputPath) ? new FileInfo(inputPath).Length : session.TotalSize;
                long updatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                string title = Path.GetFileNameWithoutExtension(session.FileName);
                if (string.IsNullOrWhiteSpace(title)) title = slot == "video-1" ? "Vidéo 1" : "Vidéo 2";

                string ffmpegPath = FindFfmpegBinary();
                if (string.IsNullOrEmpty(ffmpegPath))
                {
                    // Repli sans ffmpeg (exe seul sans installeur) : on déplace le fichier tel quel pour streamer depuis le disque
                    string ext = Path.GetExtension(session.FileName).ToLowerInvariant();
                    if (ext != ".mp4" && ext != ".m4v" && ext != ".webm" && ext != ".mov" && ext != ".ogv") ext = ".mp4";
                    string storedName = $"{slot}-{updatedAt}{ext}";
                    string finalPath = Path.Combine(mediaDir, storedName);
                    File.Move(inputPath, finalPath, true);

                    var fallbackMeta = new PublicMediaSlotMeta
                    {
                        Id = slot,
                        Title = title,
                        FileName = session.FileName,
                        StoredFileName = storedName,
                        MimeType = InferMimeType(ext),
                        Size = originalSize,
                        OriginalSize = originalSize,
                        DurationSec = null,
                        Optimized = false,
                        UpdatedAt = updatedAt
                    };
                    SaveMetaToDisk(fallbackMeta);
                    lock (syncLock)
                    {
                        metas[slot] = fallbackMeta;
                        job.Meta = fallbackMeta;
                        job.ProgressPct = 100;
                        job.Status = "done";
                    }
                    CleanupOldSlotVideos(slot, storedName);
                    return;
                }

                try { if (File.Exists(outputTmpPath)) File.Delete(outputTmpPath); } catch { }

                var psi = new ProcessStartInfo
                {
                    FileName = ffmpegPath,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                foreach (var arg in new[]
                {
                    "-y", "-nostdin", "-hide_banner",
                    "-i", inputPath,
                    "-map", "0:v:0",
                    "-map", "0:a:0?",
                    "-vf", "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                    "-r", "30",
                    "-c:v", "libx264", "-preset", "veryfast", "-tune", "fastdecode", "-crf", "23", "-maxrate", "4M", "-bufsize", "8M",
                    "-g", "60", "-keyint_min", "30", "-sc_threshold", "0",
                    "-pix_fmt", "yuv420p", "-profile:v", "main", "-level:v", "3.1",
                    "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "48000",
                    "-movflags", "+faststart",
                    "-progress", "pipe:1",
                    outputTmpPath
                })
                {
                    psi.ArgumentList.Add(arg);
                }

                using var proc = Process.Start(psi);
                if (proc == null)
                    throw new InvalidOperationException("Impossible de démarrer ffmpeg.");

                lock (syncLock)
                {
                    if (ct.IsCancellationRequested)
                    {
                        try { proc.Kill(true); } catch { }
                        return;
                    }
                    job.ActiveProcess = proc;
                }

                double? durationSec = null;
                long totalUs = 0;
                var lastErrLines = new Queue<string>(8);

                var stderrTask = Task.Run(async () =>
                {
                    string line;
                    while ((line = await proc.StandardError.ReadLineAsync().ConfigureAwait(false)) != null)
                    {
                        var m = DurationRegex.Match(line);
                        if (m.Success &&
                            int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out int hh) &&
                            int.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out int mm) &&
                            double.TryParse(m.Groups[3].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out double ss))
                        {
                            double dur = hh * 3600.0 + mm * 60.0 + ss;
                            if (dur > 0)
                            {
                                durationSec = dur;
                                Interlocked.Exchange(ref totalUs, (long)(dur * 1_000_000.0));
                            }
                        }
                        if (!string.IsNullOrWhiteSpace(line))
                        {
                            if (lastErrLines.Count >= 6) lastErrLines.Dequeue();
                            lastErrLines.Enqueue(line.Trim());
                        }
                    }
                });

                var stdoutTask = Task.Run(async () =>
                {
                    string line;
                    while ((line = await proc.StandardOutput.ReadLineAsync().ConfigureAwait(false)) != null)
                    {
                        if (line.StartsWith("out_time_us=", StringComparison.Ordinal))
                        {
                            if (long.TryParse(line.Substring("out_time_us=".Length), NumberStyles.Integer, CultureInfo.InvariantCulture, out long outUs))
                            {
                                long denom = Interlocked.Read(ref totalUs);
                                if (denom > 0)
                                {
                                    int pct = (int)Math.Clamp((outUs * 100L) / denom, 1L, 99L);
                                    lock (syncLock)
                                    {
                                        if (job.Status == "converting" && pct > job.ProgressPct)
                                            job.ProgressPct = pct;
                                    }
                                }
                            }
                        }
                    }
                });

                proc.WaitForExit();
                Task.WaitAll(stderrTask, stdoutTask);

                lock (syncLock)
                {
                    job.ActiveProcess = null;
                }

                if (ct.IsCancellationRequested)
                {
                    CleanupTempFiles(inputPath, outputTmpPath);
                    return;
                }

                if (proc.ExitCode != 0 || !File.Exists(outputTmpPath) || new FileInfo(outputTmpPath).Length == 0)
                {
                    string detail = lastErrLines.Count > 0 ? string.Join(" | ", lastErrLines) : $"code {proc.ExitCode}";
                    throw new InvalidOperationException($"Échec de la conversion ffmpeg ({detail}).");
                }

                long optimizedSize = new FileInfo(outputTmpPath).Length;
                string storedFileName = $"{slot}-{updatedAt}.mp4";
                string finalVideoPath = Path.Combine(mediaDir, storedFileName);
                File.Move(outputTmpPath, finalVideoPath, true);
                try { if (File.Exists(inputPath)) File.Delete(inputPath); } catch { }

                var finalMeta = new PublicMediaSlotMeta
                {
                    Id = slot,
                    Title = title,
                    FileName = session.FileName,
                    StoredFileName = storedFileName,
                    MimeType = "video/mp4",
                    Size = optimizedSize,
                    OriginalSize = originalSize,
                    DurationSec = durationSec,
                    Optimized = true,
                    UpdatedAt = updatedAt
                };
                SaveMetaToDisk(finalMeta);

                lock (syncLock)
                {
                    if (!ct.IsCancellationRequested)
                    {
                        metas[slot] = finalMeta;
                        job.Meta = finalMeta;
                        job.ProgressPct = 100;
                        job.Status = "done";
                    }
                }
                CleanupOldSlotVideos(slot, storedFileName);
            }
            catch (Exception ex)
            {
                CleanupTempFiles(inputPath, outputTmpPath);
                lock (syncLock)
                {
                    if (!ct.IsCancellationRequested)
                    {
                        job.ActiveProcess = null;
                        job.Status = "error";
                        job.Error = ex.Message;
                    }
                }
            }
        }

        static void CleanupTempFiles(string inputPath, string outputTmpPath)
        {
            try { if (!string.IsNullOrEmpty(inputPath) && File.Exists(inputPath)) File.Delete(inputPath); } catch { }
            try { if (!string.IsNullOrEmpty(outputTmpPath) && File.Exists(outputTmpPath)) File.Delete(outputTmpPath); } catch { }
        }

        void CleanupOldSlotVideos(string slot, string keepFileName)
        {
            try
            {
                if (!Directory.Exists(mediaDir)) return;
                string prefix = slot + "-";
                foreach (var file in Directory.GetFiles(mediaDir, prefix + "*"))
                {
                    string name = Path.GetFileName(file);
                    if (!string.Equals(name, keepFileName, StringComparison.OrdinalIgnoreCase))
                    {
                        try { File.Delete(file); } catch { }
                    }
                }
            }
            catch { }
        }

        void CancelSlotJobLockedWrapper(string slot)
        {
            lock (syncLock)
            {
                if (jobs.TryGetValue(slot, out var existingJob))
                {
                    try { existingJob.Cts?.Cancel(); } catch { }
                    try
                    {
                        if (existingJob.ActiveProcess != null && !existingJob.ActiveProcess.HasExited)
                            existingJob.ActiveProcess.Kill(true);
                    }
                    catch { }
                }
            }
        }

        public (int, string) DeleteSlot(string slot)
        {
            if (!IsValidSlot(slot))
                return (400, "{\"ok\":false,\"error\":\"Emplacement vidéo invalide.\"}");

            CancelSlotJobLockedWrapper(slot);
            lock (syncLock)
            {
                activeUploads.Remove(slot);
                jobs.Remove(slot);
                metas.Remove(slot);
            }

            try { if (File.Exists(MetaFilePath(slot))) File.Delete(MetaFilePath(slot)); } catch { }
            CleanupTempFiles(UploadTmpPath(slot), TranscodeTmpPath(slot));
            CleanupOldSlotVideos(slot, "");
            return (200, "{\"ok\":true}");
        }

        public async Task StreamSlotAsync(NetworkStream stream, string slot, Dictionary<string, string> headers, bool headOnly)
        {
            if (!IsValidSlot(slot))
            {
                await WriteSimpleErrorAsync(stream, 400, "Bad Request").ConfigureAwait(false);
                return;
            }

            PublicMediaSlotMeta meta;
            lock (syncLock)
            {
                if (!metas.TryGetValue(slot, out meta))
                {
                    meta = ReadMetaFromDisk(slot);
                    if (meta != null) metas[slot] = meta;
                }
            }

            if (meta == null)
            {
                await WriteSimpleErrorAsync(stream, 404, "Not Found").ConfigureAwait(false);
                return;
            }

            string filePath = Path.Combine(mediaDir, meta.StoredFileName);
            if (!File.Exists(filePath))
            {
                await WriteSimpleErrorAsync(stream, 404, "Not Found").ConfigureAwait(false);
                return;
            }

            var fi = new FileInfo(filePath);
            long totalLen = fi.Length;
            if (totalLen <= 0)
            {
                await WriteSimpleErrorAsync(stream, 404, "Not Found").ConfigureAwait(false);
                return;
            }

            bool hasRange = false;
            bool isOpenEnded = false;
            long start = 0;
            long end = totalLen - 1;

            if (headers.TryGetValue("Range", out string rangeHeader) && !string.IsNullOrWhiteSpace(rangeHeader))
            {
                if (!TryParseRangeHeader(rangeHeader, totalLen, out start, out end, out isOpenEnded))
                {
                    var head416 = Encoding.ASCII.GetBytes(
                        "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                        $"Content-Range: bytes */{totalLen}\r\n" +
                        "Accept-Ranges: bytes\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n" +
                        "Access-Control-Allow-Private-Network: true\r\n" +
                        "Content-Length: 0\r\n" +
                        "Connection: close\r\n\r\n"
                    );
                    await stream.WriteAsync(head416, 0, head416.Length).ConfigureAwait(false);
                    return;
                }
                hasRange = true;
                if (isOpenEnded && (end - start + 1) > MaxOpenEndedRangeBytes)
                {
                    end = start + MaxOpenEndedRangeBytes - 1;
                }
            }

            long contentLength = end - start + 1;
            var sb = new StringBuilder();
            sb.Append(hasRange ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
            sb.Append("Content-Type: ").Append(string.IsNullOrEmpty(meta.MimeType) ? "video/mp4" : meta.MimeType).Append("\r\n");
            sb.Append("Accept-Ranges: bytes\r\n");
            if (hasRange)
                sb.Append($"Content-Range: bytes {start}-{end}/{totalLen}\r\n");
            sb.Append($"Content-Length: {contentLength}\r\n");
            sb.Append("Access-Control-Allow-Origin: *\r\n");
            sb.Append("Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n");
            sb.Append("Access-Control-Allow-Headers: Content-Type, Range\r\n");
            sb.Append("Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n");
            sb.Append("Access-Control-Allow-Private-Network: true\r\n");
            sb.Append("Cache-Control: private, max-age=3600\r\n");
            sb.Append("Connection: close\r\n\r\n");

            try
            {
                var headBytes = Encoding.ASCII.GetBytes(sb.ToString());
                await stream.WriteAsync(headBytes, 0, headBytes.Length).ConfigureAwait(false);
                if (headOnly) return;

                const int BufferSize = 262144; // 256 Ko
                byte[] buffer = new byte[BufferSize];
                using var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, BufferSize, useAsync: true);
                if (start > 0) fs.Seek(start, SeekOrigin.Begin);

                long remaining = contentLength;
                while (remaining > 0)
                {
                    int toRead = (int)Math.Min(BufferSize, remaining);
                    int n = await fs.ReadAsync(buffer, 0, toRead).ConfigureAwait(false);
                    if (n <= 0) break;
                    await stream.WriteAsync(buffer, 0, n).ConfigureAwait(false);
                    remaining -= n;
                }
            }
            catch (IOException)
            {
                // Le navigateur ferme souvent la requête Range prématurément lors d'une avance ou d'un tampon suffisant
            }
            catch (SocketException)
            {
                // Connexion fermée par le lecteur vidéo
            }
        }

        static bool TryParseRangeHeader(string header, long totalLen, out long start, out long end, out bool isOpenEnded)
        {
            start = 0;
            end = totalLen - 1;
            isOpenEnded = false;
            string trimmed = header.Trim();
            if (!trimmed.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase)) return false;
            string spec = trimmed.Substring(6).Split(',')[0].Trim();
            int dash = spec.IndexOf('-');
            if (dash < 0) return false;
            string left = spec.Substring(0, dash).Trim();
            string right = spec.Substring(dash + 1).Trim();

            if (left.Length == 0)
            {
                if (!long.TryParse(right, NumberStyles.Integer, CultureInfo.InvariantCulture, out long suffixLen) || suffixLen <= 0)
                    return false;
                start = Math.Max(0, totalLen - suffixLen);
                end = totalLen - 1;
                return start <= end;
            }

            if (!long.TryParse(left, NumberStyles.Integer, CultureInfo.InvariantCulture, out start) || start < 0 || start >= totalLen)
                return false;

            if (right.Length == 0)
            {
                end = totalLen - 1;
                isOpenEnded = true;
                return true;
            }

            if (!long.TryParse(right, NumberStyles.Integer, CultureInfo.InvariantCulture, out end) || end < start)
                return false;

            if (end >= totalLen) end = totalLen - 1;
            return true;
        }

        static async Task WriteSimpleErrorAsync(NetworkStream stream, int status, string reason)
        {
            var bytes = Encoding.ASCII.GetBytes(
                $"HTTP/1.1 {status} {reason}\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Private-Network: true\r\n" +
                "Content-Length: 0\r\n" +
                "Connection: close\r\n\r\n"
            );
            await stream.WriteAsync(bytes, 0, bytes.Length).ConfigureAwait(false);
        }

        static string InferMimeType(string ext)
        {
            switch (ext)
            {
                case ".webm": return "video/webm";
                case ".mov": return "video/quicktime";
                case ".ogv": return "video/ogg";
                default: return "video/mp4";
            }
        }

        string FindFfmpegBinary()
        {
            string exeName = OperatingSystem.IsWindows() ? "ffmpeg.exe" : "ffmpeg";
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

        public void Dispose()
        {
            foreach (var slot in new[] { "video-1", "video-2" })
            {
                CancelSlotJobLockedWrapper(slot);
            }
        }
    }
}
