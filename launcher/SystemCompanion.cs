using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace InsertechEvenements
{
    sealed class WifiNetworkInfo
    {
        public string Ssid = "";
        public int Signal;
        public string Security = "";
        public bool InUse;
    }

    sealed class AudioSinkInfo
    {
        public string Name = "";
        public string Description = "";
        public bool IsDefault;
    }

    sealed class DisplayOutputInfo
    {
        public string Name = "";
        public string Description = "";
        public bool Enabled;
        public int Width;
        public int Height;
        public int X;
        public int Y;
    }

    // Contrôles système locaux pour les serveurs hôtes Debian X40 (Wi-Fi, double écran HDMI, audio PipeWire, alimentation).
    // Aucun shell (bash -c) : toutes les commandes sont appelées directement via ArgumentList et validation stricte.
    // 100 % compatible PublishTrimmed (Utf8JsonWriter + JsonDocument uniquement, zéro sérialisation par réflexion).
    sealed class SystemCompanion
    {
        static readonly Regex SafeSinkRegex = new Regex(@"^[a-zA-Z0-9._:@-]+$", RegexOptions.CultureInvariant);
        static readonly Regex SafeDeviceRegex = new Regex(@"^[a-zA-Z0-9._-]+$", RegexOptions.CultureInvariant);
        static readonly Regex VolumePercentRegex = new Regex(@"(\d{1,3})%", RegexOptions.CultureInvariant);

        const string UpdaterBinaryPath = "/usr/local/sbin/insertech-x40-updater";
        const string UpdaterStatusPath = "/var/lib/insertech-updater/status.json";
        const string InstalledVersionPath = "/opt/evenements/version.txt";
        const string UnattendedConfPath = "/etc/apt/apt.conf.d/51insertech-unattended-upgrades";
        const string UnattendedStampPath = "/var/lib/apt/periodic/unattended-upgrades-stamp";
        const string RebootRequiredPath = "/var/run/reboot-required";

        readonly string appDataDir;

        public SystemCompanion(string appDataDir = "")
        {
            this.appDataDir = appDataDir ?? "";
        }

        public async Task<string> BuildStatusJsonAsync()
        {
            if (!OperatingSystem.IsLinux())
            {
                return "{\"ok\":true,\"available\":false,\"platform\":\"non_linux\"}";
            }

            var (batteryPct, onAcPower) = ReadPowerSupply();
            var (wifiEnabled, activeSsid, activeWifiDevice, ipAddress) = await ReadNetworkStatusAsync().ConfigureAwait(false);
            var (volumePct, muted, defaultSink, sinks) = await ReadAudioStatusAsync().ConfigureAwait(false);
            var displays = await ReadDisplaysAsync().ConfigureAwait(false);

            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                w.WriteBoolean("available", true);
                w.WriteString("platform", "linux");
                w.WriteString("hostname", Environment.MachineName);
                if (batteryPct.HasValue) w.WriteNumber("batteryPct", batteryPct.Value);
                else w.WriteNull("batteryPct");
                if (onAcPower.HasValue) w.WriteBoolean("onAcPower", onAcPower.Value);
                else w.WriteNull("onAcPower");

                w.WritePropertyName("network");
                w.WriteStartObject();
                w.WriteBoolean("wifiEnabled", wifiEnabled);
                if (!string.IsNullOrEmpty(activeSsid)) w.WriteString("activeSsid", activeSsid);
                else w.WriteNull("activeSsid");
                if (!string.IsNullOrEmpty(activeWifiDevice)) w.WriteString("activeWifiDevice", activeWifiDevice);
                else w.WriteNull("activeWifiDevice");
                if (!string.IsNullOrEmpty(ipAddress)) w.WriteString("ipAddress", ipAddress);
                else w.WriteNull("ipAddress");
                w.WriteEndObject();

                w.WritePropertyName("audio");
                w.WriteStartObject();
                if (volumePct.HasValue) w.WriteNumber("volumePct", volumePct.Value);
                else w.WriteNull("volumePct");
                w.WriteBoolean("muted", muted);
                if (!string.IsNullOrEmpty(defaultSink)) w.WriteString("defaultSink", defaultSink);
                else w.WriteNull("defaultSink");
                w.WriteStartArray("sinks");
                foreach (var s in sinks)
                {
                    w.WriteStartObject();
                    w.WriteString("name", s.Name);
                    w.WriteString("description", s.Description);
                    w.WriteBoolean("isDefault", s.IsDefault);
                    w.WriteEndObject();
                }
                w.WriteEndArray();
                w.WriteEndObject();

                w.WriteStartArray("displays");
                foreach (var d in displays)
                {
                    w.WriteStartObject();
                    w.WriteString("name", d.Name);
                    w.WriteString("description", d.Description);
                    w.WriteBoolean("enabled", d.Enabled);
                    w.WriteNumber("width", d.Width);
                    w.WriteNumber("height", d.Height);
                    w.WriteNumber("x", d.X);
                    w.WriteNumber("y", d.Y);
                    w.WriteEndObject();
                }
                w.WriteEndArray();

                w.WritePropertyName("updates");
                await WriteUpdateStatusAsync(w).ConfigureAwait(false);

                w.WriteEndObject();
            }
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        public async Task<string> BuildUpdateStatusJsonAsync()
        {
            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                await WriteUpdateStatusAsync(w).ConfigureAwait(false);
            }
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        async Task WriteUpdateStatusAsync(Utf8JsonWriter w)
        {
            string installedVersion = ReadInstalledVersion();
            bool updaterInstalled = OperatingSystem.IsLinux() && File.Exists(UpdaterBinaryPath);
            bool running = false;
            if (OperatingSystem.IsLinux())
            {
                running = await IsUnitActiveOrActivatingAsync("insertech-x40-updater.service").ConfigureAwait(false) ||
                          await IsUnitActiveOrActivatingAsync("insertech-x40-updater-manual.service").ConfigureAwait(false);
            }

            string state = "idle";
            string remoteVersion = null;
            string stagedVersion = null;
            string lastCheckedAt = null;
            string lastAppliedAt = null;
            string lastAppliedVersion = null;
            string error = null;
            string message = null;
            bool needsReload = false;

            if (OperatingSystem.IsLinux() && File.Exists(UpdaterStatusPath))
            {
                try
                {
                    using var doc = JsonDocument.Parse(File.ReadAllBytes(UpdaterStatusPath));
                    var root = doc.RootElement;
                    if (root.TryGetProperty("state", out var sEl) && sEl.ValueKind == JsonValueKind.String)
                        state = sEl.GetString() ?? "idle";
                    if (root.TryGetProperty("installedVersion", out var ivEl) && ivEl.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(ivEl.GetString()))
                        installedVersion = ivEl.GetString()!;
                    if (root.TryGetProperty("remoteVersion", out var rvEl) && rvEl.ValueKind == JsonValueKind.String)
                        remoteVersion = rvEl.GetString();
                    if (root.TryGetProperty("stagedVersion", out var svEl) && svEl.ValueKind == JsonValueKind.String)
                        stagedVersion = svEl.GetString();
                    if (root.TryGetProperty("lastCheckedAt", out var lcEl) && lcEl.ValueKind == JsonValueKind.String)
                        lastCheckedAt = lcEl.GetString();
                    if (root.TryGetProperty("lastAppliedAt", out var laEl) && laEl.ValueKind == JsonValueKind.String)
                        lastAppliedAt = laEl.GetString();
                    if (root.TryGetProperty("lastAppliedVersion", out var lavEl) && lavEl.ValueKind == JsonValueKind.String)
                        lastAppliedVersion = lavEl.GetString();
                    if (root.TryGetProperty("error", out var eEl) && eEl.ValueKind == JsonValueKind.String)
                        error = eEl.GetString();
                    if (root.TryGetProperty("message", out var mEl) && mEl.ValueKind == JsonValueKind.String)
                        message = mEl.GetString();
                    if (root.TryGetProperty("needsReload", out var nrEl) &&
                        (nrEl.ValueKind == JsonValueKind.True || nrEl.ValueKind == JsonValueKind.False))
                        needsReload = nrEl.GetBoolean();
                }
                catch { }
            }

            bool debianSecEnabled = OperatingSystem.IsLinux() && File.Exists(UnattendedConfPath);
            bool rebootRequired = OperatingSystem.IsLinux() && File.Exists(RebootRequiredPath);
            string debianLastRunAt = null;
            if (OperatingSystem.IsLinux() && File.Exists(UnattendedStampPath))
            {
                try
                {
                    debianLastRunAt = File.GetLastWriteTimeUtc(UnattendedStampPath).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
                }
                catch { }
            }

            w.WriteStartObject();
            w.WriteBoolean("ok", true);
            w.WriteBoolean("updaterInstalled", updaterInstalled);
            w.WriteBoolean("running", running);
            w.WriteString("state", state);
            w.WriteString("installedVersion", installedVersion);
            if (!string.IsNullOrEmpty(remoteVersion)) w.WriteString("remoteVersion", remoteVersion);
            else w.WriteNull("remoteVersion");
            if (!string.IsNullOrEmpty(stagedVersion)) w.WriteString("stagedVersion", stagedVersion);
            else w.WriteNull("stagedVersion");
            if (!string.IsNullOrEmpty(lastCheckedAt)) w.WriteString("lastCheckedAt", lastCheckedAt);
            else w.WriteNull("lastCheckedAt");
            if (!string.IsNullOrEmpty(lastAppliedAt)) w.WriteString("lastAppliedAt", lastAppliedAt);
            else w.WriteNull("lastAppliedAt");
            if (!string.IsNullOrEmpty(lastAppliedVersion)) w.WriteString("lastAppliedVersion", lastAppliedVersion);
            else w.WriteNull("lastAppliedVersion");
            w.WriteBoolean("needsReload", needsReload);
            if (!string.IsNullOrEmpty(error)) w.WriteString("error", error);
            else w.WriteNull("error");
            if (!string.IsNullOrEmpty(message)) w.WriteString("message", message);
            else w.WriteNull("message");
            w.WritePropertyName("debianSecurity");
            w.WriteStartObject();
            w.WriteBoolean("enabled", debianSecEnabled);
            w.WriteBoolean("rebootRequired", rebootRequired);
            if (!string.IsNullOrEmpty(debianLastRunAt)) w.WriteString("lastRunAt", debianLastRunAt);
            else w.WriteNull("lastRunAt");
            w.WriteEndObject();
            w.WriteEndObject();
        }

        static string ReadInstalledVersion()
        {
            if (OperatingSystem.IsLinux() && File.Exists(InstalledVersionPath))
            {
                try
                {
                    string v = File.ReadAllText(InstalledVersionPath).Trim().TrimStart('v', 'V');
                    if (!string.IsNullOrEmpty(v)) return v;
                }
                catch { }
            }
            var asmVer = typeof(Program).Assembly.GetName().Version;
            if (asmVer != null)
            {
                return $"{asmVer.Major}.{asmVer.Minor}.{Math.Max(0, asmVer.Build)}";
            }
            return "0.0.0";
        }

        static async Task<bool> IsUnitActiveOrActivatingAsync(string unit)
        {
            var (_, stdout, _) = await RunCommandAsync("systemctl", new[] { "is-active", unit }, 3000).ConfigureAwait(false);
            string s = stdout.Trim();
            return s == "active" || s == "activating";
        }

        public async Task<(int, string)> TriggerUpdateAsync(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            if (!File.Exists(UpdaterBinaryPath))
                return (400, "{\"ok\":false,\"error\":\"Service de mise à jour X40 non installé sur ce poste.\"}");

            try
            {
                string mode = "manual";
                if (body != null && body.Length > 0)
                {
                    using var doc = JsonDocument.Parse(body);
                    if (doc.RootElement.TryGetProperty("mode", out var mEl) && mEl.ValueKind == JsonValueKind.String)
                        mode = (mEl.GetString() ?? "manual").Trim();
                }

                if (mode != "manual" && mode != "auto")
                    return (400, "{\"ok\":false,\"error\":\"Mode de mise à jour invalide.\"}");

                string unit = mode == "auto" ? "insertech-x40-updater.service" : "insertech-x40-updater-manual.service";
                var (ok, _, stderr) = await RunCommandAsync("systemctl", new[] { "start", "--no-block", unit }, 8000).ConfigureAwait(false);
                if (!ok)
                {
                    return (400, "{\"ok\":false,\"error\":" +
                        JsonSerializer.Serialize(string.IsNullOrWhiteSpace(stderr) ? "Impossible de démarrer la mise à jour." : stderr.Trim(), AppJson.Default.String) +
                        "}");
                }

                return (200, await BuildUpdateStatusJsonAsync().ConfigureAwait(false));
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public (int, string) ReportSessionActivity(byte[] body)
        {
            if (string.IsNullOrWhiteSpace(appDataDir))
                return (200, "{\"ok\":true}");

            try
            {
                bool busy = false;
                if (body != null && body.Length > 0)
                {
                    using var doc = JsonDocument.Parse(body);
                    if (doc.RootElement.TryGetProperty("busy", out var bEl) &&
                        (bEl.ValueKind == JsonValueKind.True || bEl.ValueKind == JsonValueKind.False))
                    {
                        busy = bEl.GetBoolean();
                    }
                }

                Directory.CreateDirectory(appDataDir);
                string target = Path.Combine(appDataDir, "session-active.json");
                string tmp = target + ".tmp";
                long nowSec = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                string json = "{\"busy\":" + (busy ? "true" : "false") + ",\"updatedAt\":" + nowSec.ToString(CultureInfo.InvariantCulture) + "}\n";
                File.WriteAllText(tmp, json, new UTF8Encoding(false));
                File.Move(tmp, target, true);
                return (200, "{\"ok\":true}");
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public async Task<string> ScanWifiJsonAsync()
        {
            if (!OperatingSystem.IsLinux())
                return "{\"ok\":true,\"available\":false,\"networks\":[]}";

            var (ok, stdout, stderr) = await RunCommandAsync(
                "nmcli",
                new[] { "-t", "-f", "SSID,SIGNAL,SECURITY,IN-USE", "dev", "wifi", "list", "--rescan", "yes" },
                15000
            ).ConfigureAwait(false);

            if (!ok)
            {
                return "{\"ok\":false,\"networks\":[],\"error\":" +
                       JsonSerializer.Serialize(string.IsNullOrWhiteSpace(stderr) ? "Impossible de scanner les réseaux Wi-Fi." : stderr.Trim(), AppJson.Default.String) +
                       "}";
            }

            var bySsid = new Dictionary<string, WifiNetworkInfo>(StringComparer.Ordinal);
            foreach (var rawLine in stdout.Split('\n'))
            {
                string line = rawLine.TrimEnd('\r');
                if (string.IsNullOrWhiteSpace(line)) continue;
                var parts = SplitNmcliEscapedLine(line);
                if (parts.Count < 4) continue;
                string ssid = parts[0].Trim();
                if (string.IsNullOrEmpty(ssid)) continue;
                int.TryParse(parts[1].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int signal);
                string security = parts[2].Trim();
                bool inUse = parts[3].Trim() == "*";

                if (!bySsid.TryGetValue(ssid, out var existing) ||
                    (inUse && !existing.InUse) ||
                    (inUse == existing.InUse && signal > existing.Signal))
                {
                    bySsid[ssid] = new WifiNetworkInfo
                    {
                        Ssid = ssid,
                        Signal = Math.Clamp(signal, 0, 100),
                        Security = security,
                        InUse = inUse
                    };
                }
            }

            var ordered = bySsid.Values
                .OrderByDescending(n => n.InUse)
                .ThenByDescending(n => n.Signal)
                .ThenBy(n => n.Ssid, StringComparer.OrdinalIgnoreCase)
                .ToList();

            using var ms = new MemoryStream();
            using (var w = new Utf8JsonWriter(ms))
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                w.WriteBoolean("available", true);
                w.WriteStartArray("networks");
                foreach (var n in ordered)
                {
                    w.WriteStartObject();
                    w.WriteString("ssid", n.Ssid);
                    w.WriteNumber("signal", n.Signal);
                    w.WriteString("security", n.Security);
                    w.WriteBoolean("inUse", n.InUse);
                    w.WriteEndObject();
                }
                w.WriteEndArray();
                w.WriteEndObject();
            }
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        public async Task<(int, string)> ConnectWifiAsync(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            try
            {
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                string ssid = root.TryGetProperty("ssid", out var sEl) ? (sEl.GetString() ?? "").Trim() : "";
                string password = root.TryGetProperty("password", out var pEl) ? (pEl.GetString() ?? "") : "";

                if (ssid.Length == 0 || ssid.Length > 128 || HasControlChars(ssid))
                    return (400, "{\"ok\":false,\"error\":\"Nom de réseau Wi-Fi invalide.\"}");
                if (password.Length > 256 || HasControlChars(password))
                    return (400, "{\"ok\":false,\"error\":\"Mot de passe Wi-Fi invalide.\"}");

                var args = new List<string> { "dev", "wifi", "connect", ssid };
                if (!string.IsNullOrEmpty(password))
                {
                    args.Add("password");
                    args.Add(password);
                }

                var (ok, stdout, stderr) = await RunCommandAsync("nmcli", args, 20000).ConfigureAwait(false);
                if (!ok)
                {
                    string msg = string.IsNullOrWhiteSpace(stderr) ? stdout.Trim() : stderr.Trim();
                    if (string.IsNullOrWhiteSpace(msg)) msg = "Connexion Wi-Fi refusée. Vérifiez le mot de passe.";
                    return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(msg, AppJson.Default.String) + "}");
                }

                return (200, "{\"ok\":true,\"ssid\":" + JsonSerializer.Serialize(ssid, AppJson.Default.String) + "}");
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public async Task<(int, string)> DisconnectWifiAsync(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            try
            {
                string device = "";
                if (body != null && body.Length > 0)
                {
                    using var doc = JsonDocument.Parse(body);
                    if (doc.RootElement.TryGetProperty("device", out var dEl) && dEl.ValueKind == JsonValueKind.String)
                        device = (dEl.GetString() ?? "").Trim();
                }

                if (string.IsNullOrEmpty(device))
                {
                    var (_, _, activeDevice, _) = await ReadNetworkStatusAsync().ConfigureAwait(false);
                    device = activeDevice;
                }

                if (string.IsNullOrEmpty(device) || !SafeDeviceRegex.IsMatch(device))
                    return (400, "{\"ok\":false,\"error\":\"Aucune interface Wi-Fi active à déconnecter.\"}");

                var (ok, _, stderr) = await RunCommandAsync("nmcli", new[] { "dev", "disconnect", device }, 10000).ConfigureAwait(false);
                if (!ok)
                    return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(string.IsNullOrWhiteSpace(stderr) ? "Déconnexion impossible." : stderr.Trim(), AppJson.Default.String) + "}");

                return (200, "{\"ok\":true}");
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public async Task<(int, string)> SetAudioAsync(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            try
            {
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;

                if (root.TryGetProperty("sink", out var sinkEl) && sinkEl.ValueKind == JsonValueKind.String)
                {
                    string sink = (sinkEl.GetString() ?? "").Trim();
                    if (!SafeSinkRegex.IsMatch(sink))
                        return (400, "{\"ok\":false,\"error\":\"Sortie audio invalide.\"}");
                    var (okSink, _, errSink) = await RunCommandAsync("pactl", new[] { "set-default-sink", sink }, 8000, includeAudioEnv: true).ConfigureAwait(false);
                    if (!okSink)
                        return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(string.IsNullOrWhiteSpace(errSink) ? "Impossible de changer la sortie audio." : errSink.Trim(), AppJson.Default.String) + "}");
                }

                if (root.TryGetProperty("volumePct", out var volEl) && volEl.ValueKind == JsonValueKind.Number)
                {
                    int pct = Math.Clamp(volEl.GetInt32(), 0, 100);
                    var (okVol, _, errVol) = await RunCommandAsync("pactl", new[] { "set-sink-volume", "@DEFAULT_SINK@", $"{pct}%" }, 8000, includeAudioEnv: true).ConfigureAwait(false);
                    if (!okVol)
                        return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(string.IsNullOrWhiteSpace(errVol) ? "Impossible de régler le volume." : errVol.Trim(), AppJson.Default.String) + "}");
                }

                if (root.TryGetProperty("muted", out var muteEl) &&
                    (muteEl.ValueKind == JsonValueKind.True || muteEl.ValueKind == JsonValueKind.False))
                {
                    string arg = muteEl.GetBoolean() ? "1" : "0";
                    var (okMute, _, errMute) = await RunCommandAsync("pactl", new[] { "set-sink-mute", "@DEFAULT_SINK@", arg }, 8000, includeAudioEnv: true).ConfigureAwait(false);
                    if (!okMute)
                        return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(string.IsNullOrWhiteSpace(errMute) ? "Impossible de couper/rétablir le son." : errMute.Trim(), AppJson.Default.String) + "}");
                }

                return (200, await BuildStatusJsonAsync().ConfigureAwait(false));
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public async Task<(int, string)> ApplyDisplayModeAsync(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            try
            {
                using var doc = JsonDocument.Parse(body);
                string mode = doc.RootElement.TryGetProperty("mode", out var mEl) ? (mEl.GetString() ?? "").Trim() : "";
                if (mode != "extend" && mode != "mirror" && mode != "internal" && mode != "external")
                    return (400, "{\"ok\":false,\"error\":\"Mode d'affichage invalide.\"}");

                var displays = await ReadDisplaysAsync().ConfigureAwait(false);
                if (displays.Count == 0)
                    return (400, "{\"ok\":false,\"error\":\"Aucun écran Wayland détecté (wlr-randr).\"}");

                var internalOut = displays.FirstOrDefault(d =>
                    d.Name.StartsWith("eDP", StringComparison.OrdinalIgnoreCase) ||
                    d.Name.StartsWith("LVDS", StringComparison.OrdinalIgnoreCase));
                var externalOut = displays.FirstOrDefault(d =>
                    d.Name.StartsWith("HDMI", StringComparison.OrdinalIgnoreCase) ||
                    d.Name.StartsWith("DP", StringComparison.OrdinalIgnoreCase));

                if (internalOut == null) internalOut = displays[0];

                var args = new List<string>();
                if (mode == "internal" || externalOut == null)
                {
                    args.Add("--output"); args.Add(internalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add("0,0");
                    if (externalOut != null)
                    {
                        args.Add("--output"); args.Add(externalOut.Name); args.Add("--off");
                    }
                }
                else if (mode == "external")
                {
                    args.Add("--output"); args.Add(externalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add("0,0");
                    if (internalOut.Name != externalOut.Name)
                    {
                        args.Add("--output"); args.Add(internalOut.Name); args.Add("--off");
                    }
                }
                else if (mode == "mirror")
                {
                    args.Add("--output"); args.Add(internalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add("0,0");
                    args.Add("--output"); args.Add(externalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add("0,0");
                }
                else
                {
                    int extX = internalOut.Width > 0 ? internalOut.Width : 1920;
                    args.Add("--output"); args.Add(internalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add("0,0");
                    args.Add("--output"); args.Add(externalOut.Name); args.Add("--on"); args.Add("--pos"); args.Add($"{extX},0");
                }

                var (ok, _, stderr) = await RunCommandAsync("wlr-randr", args, 8000, includeWaylandEnv: true).ConfigureAwait(false);
                if (!ok)
                    return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(string.IsNullOrWhiteSpace(stderr) ? "Impossible d'appliquer ce mode d'écran." : stderr.Trim(), AppJson.Default.String) + "}");

                return (200, await BuildStatusJsonAsync().ConfigureAwait(false));
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        public (int, string) SchedulePowerAction(byte[] body)
        {
            if (!OperatingSystem.IsLinux())
                return (400, "{\"ok\":false,\"error\":\"Disponible uniquement sur Linux.\"}");

            try
            {
                using var doc = JsonDocument.Parse(body);
                string action = doc.RootElement.TryGetProperty("action", out var aEl) ? (aEl.GetString() ?? "").Trim() : "";
                if (action != "poweroff" && action != "reboot")
                    return (400, "{\"ok\":false,\"error\":\"Action d'alimentation invalide.\"}");

                _ = Task.Run(async () =>
                {
                    await Task.Delay(400).ConfigureAwait(false);
                    await RunCommandAsync("systemctl", new[] { action }, 8000).ConfigureAwait(false);
                });

                return (200, "{\"ok\":true,\"action\":" + JsonSerializer.Serialize(action, AppJson.Default.String) + "}");
            }
            catch (Exception ex)
            {
                return (400, "{\"ok\":false,\"error\":" + JsonSerializer.Serialize(ex.Message, AppJson.Default.String) + "}");
            }
        }

        static (int? batteryPct, bool? onAcPower) ReadPowerSupply()
        {
            int? bat = null;
            bool? ac = null;
            try
            {
                const string root = "/sys/class/power_supply";
                if (!Directory.Exists(root)) return (null, null);
                foreach (var dir in Directory.GetDirectories(root))
                {
                    string typePath = Path.Combine(dir, "type");
                    if (!File.Exists(typePath)) continue;
                    string kind = File.ReadAllText(typePath).Trim();
                    if (string.Equals(kind, "Battery", StringComparison.OrdinalIgnoreCase))
                    {
                        string capPath = Path.Combine(dir, "capacity");
                        if (File.Exists(capPath) && int.TryParse(File.ReadAllText(capPath).Trim(), out int pct))
                            bat = Math.Clamp(pct, 0, 100);
                    }
                    else if (string.Equals(kind, "Mains", StringComparison.OrdinalIgnoreCase))
                    {
                        string onlinePath = Path.Combine(dir, "online");
                        if (File.Exists(onlinePath))
                            ac = File.ReadAllText(onlinePath).Trim() == "1";
                    }
                }
            }
            catch { }
            return (bat, ac);
        }

        async Task<(bool wifiEnabled, string activeSsid, string activeWifiDevice, string ipAddress)> ReadNetworkStatusAsync()
        {
            bool wifiEnabled = false;
            string activeSsid = "";
            string activeWifiDevice = "";
            string ipAddress = "";

            var (okRadio, radioOut, _) = await RunCommandAsync("nmcli", new[] { "radio", "wifi" }, 5000).ConfigureAwait(false);
            if (okRadio) wifiEnabled = radioOut.Trim().Equals("enabled", StringComparison.OrdinalIgnoreCase);

            var (okDev, devOut, _) = await RunCommandAsync("nmcli", new[] { "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "dev", "status" }, 5000).ConfigureAwait(false);
            if (okDev)
            {
                foreach (var raw in devOut.Split('\n'))
                {
                    var parts = SplitNmcliEscapedLine(raw.TrimEnd('\r'));
                    if (parts.Count >= 4 && parts[1] == "wifi" && parts[2].StartsWith("connected", StringComparison.OrdinalIgnoreCase))
                    {
                        activeWifiDevice = parts[0];
                        activeSsid = parts[3];
                        break;
                    }
                }
            }

            var (okIp, ipOut, _) = await RunCommandAsync("nmcli", new[] { "-t", "-f", "IP4.ADDRESS", "dev", "show" }, 5000).ConfigureAwait(false);
            if (okIp)
            {
                foreach (var raw in ipOut.Split('\n'))
                {
                    string line = raw.Trim();
                    int idx = line.IndexOf(':');
                    if (idx < 0) continue;
                    string val = line.Substring(idx + 1).Split('/')[0].Trim();
                    if (!string.IsNullOrEmpty(val) && val != "127.0.0.1")
                    {
                        ipAddress = val;
                        break;
                    }
                }
            }

            return (wifiEnabled, activeSsid, activeWifiDevice, ipAddress);
        }

        async Task<(int? volumePct, bool muted, string defaultSink, List<AudioSinkInfo> sinks)> ReadAudioStatusAsync()
        {
            int? volumePct = null;
            bool muted = false;
            string defaultSink = "";
            var sinks = new List<AudioSinkInfo>();

            var (okDef, defOut, _) = await RunCommandAsync("pactl", new[] { "get-default-sink" }, 5000, includeAudioEnv: true).ConfigureAwait(false);
            if (okDef) defaultSink = defOut.Trim();

            var (okVol, volOut, _) = await RunCommandAsync("pactl", new[] { "get-sink-volume", "@DEFAULT_SINK@" }, 5000, includeAudioEnv: true).ConfigureAwait(false);
            if (okVol)
            {
                var m = VolumePercentRegex.Match(volOut);
                if (m.Success && int.TryParse(m.Groups[1].Value, out int parsed))
                    volumePct = Math.Clamp(parsed, 0, 150);
            }

            var (okMute, muteOut, _) = await RunCommandAsync("pactl", new[] { "get-sink-mute", "@DEFAULT_SINK@" }, 5000, includeAudioEnv: true).ConfigureAwait(false);
            if (okMute) muted = muteOut.Contains("yes", StringComparison.OrdinalIgnoreCase) || muteOut.Contains("oui", StringComparison.OrdinalIgnoreCase);

            var (okList, listOut, _) = await RunCommandAsync("pactl", new[] { "list", "sinks" }, 5000, includeAudioEnv: true).ConfigureAwait(false);
            if (okList)
            {
                AudioSinkInfo current = null;
                foreach (var raw in listOut.Split('\n'))
                {
                    string line = raw.Trim();
                    if (line.StartsWith("Sink #", StringComparison.OrdinalIgnoreCase))
                    {
                        current = new AudioSinkInfo();
                        sinks.Add(current);
                    }
                    else if (current != null && line.StartsWith("Name:", StringComparison.OrdinalIgnoreCase))
                    {
                        current.Name = line.Substring(5).Trim();
                        current.IsDefault = !string.IsNullOrEmpty(defaultSink) &&
                                            string.Equals(current.Name, defaultSink, StringComparison.Ordinal);
                    }
                    else if (current != null && line.StartsWith("Description:", StringComparison.OrdinalIgnoreCase))
                    {
                        current.Description = line.Substring(12).Trim();
                    }
                }
                sinks.RemoveAll(s => string.IsNullOrEmpty(s.Name));
                foreach (var s in sinks)
                {
                    if (string.IsNullOrEmpty(s.Description)) s.Description = s.Name;
                }
            }

            return (volumePct, muted, defaultSink, sinks);
        }

        async Task<List<DisplayOutputInfo>> ReadDisplaysAsync()
        {
            var list = new List<DisplayOutputInfo>();
            var (ok, stdout, _) = await RunCommandAsync("wlr-randr", new[] { "--json" }, 5000, includeWaylandEnv: true).ConfigureAwait(false);
            if (!ok || string.IsNullOrWhiteSpace(stdout)) return list;

            try
            {
                using var doc = JsonDocument.Parse(stdout);
                if (doc.RootElement.ValueKind != JsonValueKind.Array) return list;
                foreach (var el in doc.RootElement.EnumerateArray())
                {
                    var d = new DisplayOutputInfo
                    {
                        Name = el.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "") : "",
                        Description = el.TryGetProperty("description", out var descEl) ? (descEl.GetString() ?? "") : "",
                        Enabled = el.TryGetProperty("enabled", out var enEl) && enEl.ValueKind == JsonValueKind.True
                    };
                    if (el.TryGetProperty("position", out var posEl) && posEl.ValueKind == JsonValueKind.Object)
                    {
                        d.X = posEl.TryGetProperty("x", out var xEl) && xEl.ValueKind == JsonValueKind.Number ? xEl.GetInt32() : 0;
                        d.Y = posEl.TryGetProperty("y", out var yEl) && yEl.ValueKind == JsonValueKind.Number ? yEl.GetInt32() : 0;
                    }
                    if (el.TryGetProperty("modes", out var modesEl) && modesEl.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var m in modesEl.EnumerateArray())
                        {
                            bool isCurrent = m.TryGetProperty("current", out var curEl) && curEl.ValueKind == JsonValueKind.True;
                            bool isPreferred = m.TryGetProperty("preferred", out var prefEl) && prefEl.ValueKind == JsonValueKind.True;
                            if (isCurrent || (d.Width == 0 && isPreferred))
                            {
                                d.Width = m.TryGetProperty("width", out var wEl) && wEl.ValueKind == JsonValueKind.Number ? wEl.GetInt32() : 0;
                                d.Height = m.TryGetProperty("height", out var hEl) && hEl.ValueKind == JsonValueKind.Number ? hEl.GetInt32() : 0;
                                if (isCurrent) break;
                            }
                        }
                    }
                    if (!string.IsNullOrEmpty(d.Name)) list.Add(d);
                }
            }
            catch { }
            return list;
        }

        static List<string> SplitNmcliEscapedLine(string line)
        {
            var result = new List<string>();
            var sb = new StringBuilder();
            bool escaped = false;
            foreach (char c in line)
            {
                if (escaped)
                {
                    sb.Append(c);
                    escaped = false;
                }
                else if (c == '\\')
                {
                    escaped = true;
                }
                else if (c == ':')
                {
                    result.Add(sb.ToString());
                    sb.Clear();
                }
                else
                {
                    sb.Append(c);
                }
            }
            result.Add(sb.ToString());
            return result;
        }

        static bool HasControlChars(string s)
        {
            foreach (char c in s)
            {
                if (char.IsControl(c)) return true;
            }
            return false;
        }

        static string ResolveXdgRuntimeDir()
        {
            string existing = Environment.GetEnvironmentVariable("XDG_RUNTIME_DIR");
            if (!string.IsNullOrWhiteSpace(existing) && Directory.Exists(existing)) return existing;
            try
            {
                if (Directory.Exists("/run/user"))
                {
                    foreach (var d in Directory.GetDirectories("/run/user"))
                    {
                        try
                        {
                            if (Directory.GetFiles(d, "wayland-*").Length > 0 ||
                                File.Exists(Path.Combine(d, "pulse", "native")))
                            {
                                return d;
                            }
                        }
                        catch { }
                    }
                    var first = Directory.GetDirectories("/run/user").FirstOrDefault();
                    if (!string.IsNullOrEmpty(first)) return first;
                }
            }
            catch { }
            return "";
        }

        static async Task<(bool ok, string stdout, string stderr)> RunCommandAsync(
            string fileName,
            IEnumerable<string> args,
            int timeoutMs,
            bool includeWaylandEnv = false,
            bool includeAudioEnv = false)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = fileName,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                foreach (var a in args) psi.ArgumentList.Add(a);

                if (includeWaylandEnv || includeAudioEnv)
                {
                    string runtimeDir = ResolveXdgRuntimeDir();
                    if (!string.IsNullOrEmpty(runtimeDir))
                    {
                        psi.Environment["XDG_RUNTIME_DIR"] = runtimeDir;
                        if (includeWaylandEnv && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")))
                        {
                            try
                            {
                                var sock = Directory.GetFiles(runtimeDir, "wayland-*")
                                    .Select(Path.GetFileName)
                                    .FirstOrDefault(n => n != null && !n.EndsWith(".lock", StringComparison.Ordinal));
                                if (!string.IsNullOrEmpty(sock))
                                    psi.Environment["WAYLAND_DISPLAY"] = sock;
                            }
                            catch { }
                        }
                        if (includeAudioEnv && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("PULSE_SERVER")))
                        {
                            string pulseSock = Path.Combine(runtimeDir, "pulse", "native");
                            if (File.Exists(pulseSock))
                                psi.Environment["PULSE_SERVER"] = "unix:" + pulseSock;
                        }
                    }
                }

                using var proc = Process.Start(psi);
                if (proc == null) return (false, "", $"Impossible de lancer {fileName}");

                var outTask = proc.StandardOutput.ReadToEndAsync();
                var errTask = proc.StandardError.ReadToEndAsync();
                using var cts = new CancellationTokenSource(timeoutMs);
                try
                {
                    await proc.WaitForExitAsync(cts.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    try { proc.Kill(true); } catch { }
                    return (false, "", $"Délai dépassé ({fileName}).");
                }

                string stdout = await outTask.ConfigureAwait(false);
                string stderr = await errTask.ConfigureAwait(false);
                return (proc.ExitCode == 0, stdout, stderr);
            }
            catch (Exception ex)
            {
                return (false, "", ex.Message);
            }
        }
    }
}
