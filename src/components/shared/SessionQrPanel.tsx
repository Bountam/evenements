import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Wifi, Tablet, Maximize2, Minimize2, Eye, EyeOff } from 'lucide-react';
import Button from './Button';
import TextField from './TextField';
import { buildNativeJoinLink, buildWifiQrPayload } from '../../utils/joinLink';

const WIFI_SSID_KEY = 'insertech_wifi_ssid';
const WIFI_PASSWORD_KEY = 'insertech_wifi_password';

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStored(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Stockage indisponible : le code QR reste utilisable pour cette ouverture
  }
}

// Noir sur blanc : le meilleur contraste pour les appareils photo, quel que soit le thème
function useQrDataUrl(payload: string | null): string {
  const [dataUrl, setDataUrl] = useState('');
  useEffect(() => {
    if (!payload) {
      setDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(payload, { width: 480, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((err) => console.error('Erreur génération QR Code:', err));
    return () => {
      cancelled = true;
    };
  }, [payload]);
  return dataUrl;
}

interface QrTileProps {
  step: number;
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  dataUrl: string;
  alt: string;
  large: boolean;
  children?: React.ReactNode;
}

function QrTile({ step, title, icon: Icon, dataUrl, alt, large, children }: QrTileProps) {
  return (
    <figure className="flex flex-col items-center text-center gap-2 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
      <figcaption className="flex items-center gap-1.5 text-xs font-bold text-app-text">
        <span className="w-5 h-5 rounded-full bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center text-micro font-bold tabular-nums">
          {step}
        </span>
        <Icon size={14} className="text-app-primary-ink" aria-hidden="true" />
        <span>{title}</span>
      </figcaption>
      <div className="p-2 bg-white rounded-lg">
        {dataUrl ? (
          <img src={dataUrl} alt={alt} className={`${large ? 'w-64 h-64' : 'w-36 h-36'} object-contain`} />
        ) : (
          <div className={`${large ? 'w-64 h-64' : 'w-36 h-36'} flex items-center justify-center text-xs text-app-text-muted`}>
            Génération…
          </div>
        )}
      </div>
      {children}
    </figure>
  );
}

interface SessionQrPanelProps {
  sessionCode: string;
  cle: string;
  evenementNom?: string;
}

// Codes QR affichés par le PC hôte : 1) rejoindre le Wi-Fi (optionnel), 2) rejoindre l'événement depuis
// l'appli Android (code et clé de session dans un lien insertech://, jamais d'adresse internet).
export default function SessionQrPanel({ sessionCode, cle, evenementNom = '' }: SessionQrPanelProps) {
  const [ssid, setSsid] = useState(() => readStored(WIFI_SSID_KEY));
  const [password, setPassword] = useState(() => readStored(WIFI_PASSWORD_KEY));
  const [showPassword, setShowPassword] = useState(false);
  const [large, setLarge] = useState(false);

  useEffect(() => writeStored(WIFI_SSID_KEY, ssid.trim()), [ssid]);
  useEffect(() => writeStored(WIFI_PASSWORD_KEY, password), [password]);

  const joinUrl = buildNativeJoinLink(sessionCode, cle, evenementNom);
  const wifiPayload = ssid.trim() ? buildWifiQrPayload(ssid.trim(), password) : null;

  const joinQr = useQrDataUrl(joinUrl);
  const wifiQr = useQrDataUrl(wifiPayload);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-micro uppercase font-bold text-app-text-muted">Connexion par code QR</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLarge((v) => !v)}
          aria-pressed={large}
        >
          {large ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
          <span>{large ? 'Réduire' : 'Agrandir'}</span>
        </Button>
      </div>

      <div className={`grid gap-3 ${wifiPayload && !large ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {wifiPayload && (
          <QrTile
            step={1}
            title="Rejoindre le Wi-Fi"
            icon={Wifi}
            dataUrl={wifiQr}
            alt={`Code QR pour rejoindre le réseau Wi-Fi ${ssid.trim()}`}
            large={large}
          >
            <span className="text-micro text-app-text-muted break-all">{ssid.trim()}</span>
          </QrTile>
        )}
        <QrTile
          step={wifiPayload ? 2 : 1}
          title="Rejoindre l'événement"
          icon={Tablet}
          dataUrl={joinQr}
          alt={`Code QR pour rejoindre la session ${sessionCode} depuis l'appli Android`}
          large={large}
        >
          <span className="text-micro text-app-text-muted">Contient le code et la clé de la session</span>
        </QrTile>
      </div>

      <p className="text-micro text-app-text-muted leading-relaxed">
        Sur la tablette : « Scanner le QR du PC » dans l'appli, ou l'appareil photo Samsung, qui ouvre l'appli. La tablette se reconnecte ensuite toute seule.
        Ce QR contient la clé : ne le montrez qu'aux tablettes de l'événement.
      </p>

      <details className="rounded-xl bg-app-input border border-app-card-border p-3">
        <summary className="cursor-pointer text-xs font-bold text-app-text">
          {wifiPayload ? 'Modifier le réseau Wi-Fi' : 'Ajouter un code QR pour le Wi-Fi (partage de connexion)'}
        </summary>
        <div className="mt-3 space-y-2">
          <TextField
            id="net-wifi-ssid"
            label="Nom du réseau (SSID)"
            icon={Wifi}
            value={ssid}
            onChange={(e) => setSsid(e.target.value)}
            placeholder="Ex. Partage Insertech"
            autoComplete="off"
            inputClassName="rounded-lg"
          />
          <div className="flex items-end gap-2">
            <TextField
              id="net-wifi-password"
              label="Mot de passe (vide si réseau ouvert)"
              className="flex-grow"
              inputClassName="rounded-lg"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
            />
            <Button
              variant="secondary"
              size="icon-sm"
              className="rounded-lg"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            </Button>
          </div>
          <p className="text-micro text-app-text-muted">Mémorisé sur cet ordinateur uniquement, jamais envoyé sur le réseau.</p>
        </div>
      </details>
    </div>
  );
}
