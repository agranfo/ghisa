import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Moon,
  Share,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  type BackupSummary,
  daysSinceBackup,
  parseBackupJSON,
  shouldRemindBackup,
  summarizeBackupPayload,
} from '../utils/backup';
import { formatDateIT } from '../utils/dates';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
}

const ROUNDING_OPTIONS = [0.5, 1, 1.25, 2.5, 5];
const REST_PRESETS = [60, 90, 120, 180, 240];

interface PendingImport {
  fileName: string;
  rawText: string;
  summary: BackupSummary;
}

function triggerJsonDownload(json: string, prefix: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.download = `${prefix}-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export function SettingsSheet({ open, onClose }: SettingsSheetProps) {
  const {
    settings,
    storagePersisted,
    programs,
    sessions,
    maxes,
    updateSettings,
    exportJSON,
    importJSON,
    resetAllData,
  } = useAppData();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [customRestInput, setCustomRestInput] = useState(String(settings.defaultRestSec));

  useEffect(() => {
    setCustomRestInput(String(settings.defaultRestSec));
  }, [settings.defaultRestSec]);

  useEffect(() => {
    if (!open) {
      setFeedback(null);
      setConfirmReset(false);
      setPendingImport(null);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const hasData = programs.length > 0 || sessions.length > 0 || maxes.length > 0;
  const backupAgeDays = daysSinceBackup(settings.lastBackupAt);
  const remindBackup = shouldRemindBackup(settings.lastBackupAt, hasData);

  const handleExport = async () => {
    try {
      const json = await exportJSON(true);
      triggerJsonDownload(json, 'ghisa-backup');
      setFeedback({ kind: 'ok', text: 'Backup JSON esportato.' });
    } catch {
      setFeedback({ kind: 'err', text: "Errore durante l'esportazione." });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const text = await file.text();
      const payload = parseBackupJSON(text);
      setPendingImport({
        fileName: file.name,
        rawText: text,
        summary: summarizeBackupPayload(payload),
      });
    } catch (err) {
      setPendingImport(null);
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'File di backup non valido.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    try {
      if (importMode === 'replace' && hasData) {
        // Prima di sostituire tutto, scarica sempre una copia di sicurezza dei dati attuali
        const currentCopy = await exportJSON(true);
        triggerJsonDownload(currentCopy, 'ghisa-copia-prima-di-sostituire');
      }
      await importJSON(pendingImport.rawText, importMode);
      const modeLabel =
        importMode === 'replace'
          ? hasData
            ? 'Copia attuale scaricata e backup ripristinato (dati sostituiti).'
            : 'Backup ripristinato (dati sostituiti).'
          : 'Backup unito ai dati esistenti.';
      setPendingImport(null);
      setFeedback({ kind: 'ok', text: modeLabel });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Errore durante l’importazione.',
      });
    }
  };

  const handleSaveCustomRest = () => {
    const n = Math.round(Number(customRestInput));
    if (!Number.isFinite(n) || n <= 0) {
      setCustomRestInput(String(settings.defaultRestSec));
      return;
    }
    const clamped = Math.max(15, Math.min(1800, n));
    setCustomRestInput(String(clamped));
    void updateSettings({ defaultRestSec: clamped });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Impostazioni"
      onClick={onClose}
    >
      <div
        className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4">
          <h2 className="text-lg font-semibold text-[var(--fg)]">Impostazioni e backup</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            aria-label="Chiudi impostazioni"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="divide-y divide-[var(--border)] px-5 pb-6">
          {/* Tema */}
          <div className="py-5">
            <div className="mb-3 text-sm font-medium text-[var(--fg)]">Aspetto</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void updateSettings({ theme: 'dark' })}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                  settings.theme === 'dark'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg)]'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Scuro</span>
              </button>
              <button
                type="button"
                onClick={() => void updateSettings({ theme: 'light' })}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                  settings.theme === 'light'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg)]'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Chiaro</span>
              </button>
            </div>
          </div>

          {/* Arrotondamento */}
          <div className="py-5">
            <div className="mb-1 text-sm font-medium text-[var(--fg)]">
              Passo di arrotondamento (kg)
            </div>
            <p className="mb-3 text-xs text-[var(--fg-muted)]">
              Usato per arrotondare i carichi calcolati in percentuale sui massimali. Modificandolo si aggiornano i kg previsti nelle bozze aperte.
            </p>
            <div className="grid grid-cols-5 gap-2">
              {ROUNDING_OPTIONS.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => void updateSettings({ roundingStep: step })}
                  className={`min-h-[44px] rounded-lg border text-sm font-semibold tabular-nums transition-colors ${
                    settings.roundingStep === step
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg)]'
                  }`}
                >
                  {String(step).replace('.', ',')}
                </button>
              ))}
            </div>
          </div>

          {/* Durata timer recupero predefinita */}
          <div className="py-5">
            <div className="mb-1 text-sm font-medium text-[var(--fg)]">
              Recupero predefinito (secondi)
            </div>
            <p className="mb-3 text-xs text-[var(--fg-muted)]">
              Usato quando avvii il timer da un esercizio che non indica già un recupero nella scheda.
            </p>
            <div className="grid grid-cols-5 gap-2">
              {REST_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => void updateSettings({ defaultRestSec: sec })}
                  className={`min-h-[42px] rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                    settings.defaultRestSec === sec
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg)]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={15}
                max={1800}
                step={5}
                value={customRestInput}
                onChange={(e) => setCustomRestInput(e.target.value)}
                onBlur={handleSaveCustomRest}
                aria-label="Secondi di recupero personalizzati"
                className="font-mono-num min-h-[40px] w-24 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm font-semibold text-[var(--fg)] tabular-nums"
              />
              <button
                type="button"
                onClick={handleSaveCustomRest}
                className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--fg)]"
              >
                Applica secondi
              </button>
            </div>
          </div>

          {/* Installazione app */}
          {!isInstalled && (isInstallable || isIOS) && (
            <div className="py-5">
              <div className="mb-1 text-sm font-medium text-[var(--fg)]">
                Installa su schermata Home
              </div>
              <p className="mb-3 text-xs text-[var(--fg-muted)]">
                Usa l&apos;app a schermo intero e anche senza connessione in palestra.
              </p>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]"
                >
                  <Download className="h-4 w-4" />
                  Installa Ghisa
                </button>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide((v) => !v)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-sm font-semibold text-[var(--fg)]"
                  >
                    <Share className="h-4 w-4 text-[var(--accent)]" />
                    Istruzioni per iPhone / iPad
                  </button>
                  {showIOSGuide && (
                    <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--fg-muted)]">
                      1. Tocca il pulsante Condividi nella barra di Safari.<br />
                      2. Scorri e seleziona Aggiungi a schermata Home.<br />
                      3. Conferma in alto a destra con Aggiungi.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Backup JSON */}
          <div className="py-5">
            <div className="mb-1 text-sm font-medium text-[var(--fg)]">Backup dati (JSON)</div>
            <p className="mb-2 text-xs text-[var(--fg-muted)]">
              Tutti i dati restano salvati solo su questo dispositivo (IndexedDB).
              {storagePersisted === true
                ? ' Archivio persistente confermato dal browser.'
                : storagePersisted === false
                  ? ' Il browser non ha concesso la persistenza automatica: esporta un backup ogni tanto.'
                  : ''}
            </p>

            <div className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--fg-muted)] tabular-nums">
              <span>
                Ultimo backup:{' '}
                <strong className="font-semibold text-[var(--fg)]">
                  {settings.lastBackupAt
                    ? formatDateIT(settings.lastBackupAt.slice(0, 10))
                    : 'Mai eseguito'}
                </strong>
                {backupAgeDays !== null && backupAgeDays > 0 ? ` (${backupAgeDays} giorni fa)` : ''}
              </span>
              {remindBackup && (
                <div className="mt-1 flex items-center gap-1.5 text-[var(--accent)]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Ti conviene salvare una copia di sicurezza dei dati.</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleExport()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-sm font-semibold text-[var(--fg)] hover:border-[var(--border-strong)]"
            >
              <Download className="h-4 w-4 text-[var(--accent)]" />
              Esporta tutto in JSON
            </button>

            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[var(--fg-muted)]">
                Modalità importazione:
              </div>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`min-h-[40px] rounded-lg border text-xs font-medium ${
                    importMode === 'merge'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
                  }`}
                >
                  Unisci ai dati attuali
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`min-h-[40px] rounded-lg border text-xs font-medium ${
                    importMode === 'replace'
                      ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <Trash2 className="h-3.5 w-3.5" />
                    Sostituisci tutto
                  </span>
                </button>
              </div>

              <label className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg)] px-4 text-sm font-medium text-[var(--fg)] hover:border-[var(--accent)]">
                <Upload className="h-4 w-4 text-[var(--accent)]" />
                <span>Seleziona file JSON da verificare</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportFile}
                />
              </label>
            </div>

            {/* Anteprima e conferma prima di importare */}
            {pendingImport && (
              <div
                className={`mt-3 space-y-2.5 rounded-xl border p-3.5 text-xs ${
                  pendingImport.summary.isEmpty || importMode === 'replace'
                    ? 'border-[var(--warn)] bg-[var(--warn-soft)]'
                    : 'border-[var(--accent)] bg-[var(--accent-soft)]'
                }`}
              >
                <div className="font-semibold text-[var(--fg)]">
                  Anteprima importazione: {pendingImport.fileName}
                </div>
                <div className="grid grid-cols-3 gap-2 tabular-nums text-[var(--fg)]">
                  <div className="rounded-md bg-[var(--surface)] px-2 py-1.5 text-center">
                    <div className="font-display text-xl font-bold leading-none">
                      {pendingImport.summary.programsCount}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--fg-muted)]">schede</div>
                  </div>
                  <div className="rounded-md bg-[var(--surface)] px-2 py-1.5 text-center">
                    <div className="font-display text-xl font-bold leading-none">
                      {pendingImport.summary.sessionsCount}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--fg-muted)]">sedute</div>
                  </div>
                  <div className="rounded-md bg-[var(--surface)] px-2 py-1.5 text-center">
                    <div className="font-display text-xl font-bold leading-none">
                      {pendingImport.summary.maxesCount}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--fg-muted)]">massimali</div>
                  </div>
                </div>

                {pendingImport.summary.isEmpty && (
                  <p className="flex items-start gap-1.5 font-medium text-[var(--warn)]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Attenzione: questo file di backup è vuoto (0 schede, 0 sedute, 0 massimali).
                    </span>
                  </p>
                )}

                {importMode === 'replace' && (
                  <p className="text-[var(--fg)]">
                    {hasData
                      ? 'Confermando verrà prima scaricata una copia dei dati attuali, poi verranno sostituiti con questo file.'
                      : 'Confermando i dati verranno sostituiti con questo file.'}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] font-medium text-[var(--fg)]"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmImport()}
                    className={`min-h-[40px] rounded-lg font-semibold ${
                      importMode === 'replace'
                        ? 'bg-[var(--warn)] text-white'
                        : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    }`}
                  >
                    {importMode === 'replace'
                      ? hasData
                        ? 'Scarica copia e sostituisci'
                        : 'Conferma sostituzione'
                      : 'Conferma unione'}
                  </button>
                </div>
              </div>
            )}

            {feedback && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-medium ${
                  feedback.kind === 'ok'
                    ? 'bg-[var(--done-soft)] text-[var(--done)]'
                    : 'bg-[var(--warn-soft)] text-[var(--warn)]'
                }`}
              >
                {feedback.kind === 'ok' && <Check className="h-4 w-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>

          {/* Azzera tutti i dati */}
          <div className="py-5">
            <div className="mb-1 text-sm font-medium text-[var(--fg)]">Azzera archivio locale</div>
            <p className="mb-3 text-xs text-[var(--fg-muted)]">
              Elimina scheda, sedute salvate, massimali e impostazioni da questo dispositivo per ripartire da zero.
            </p>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--warn)] bg-transparent px-4 text-sm font-semibold text-[var(--warn)] hover:bg-[var(--warn-soft)]"
              >
                <Trash2 className="h-4 w-4" />
                Azzera tutti i dati
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[46px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-medium text-[var(--fg)]"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await resetAllData();
                    setConfirmReset(false);
                    setFeedback({ kind: 'ok', text: 'Tutti i dati locali sono stati azzerati.' });
                  }}
                  className="min-h-[46px] rounded-lg bg-[var(--warn)] text-sm font-semibold text-white"
                >
                  Conferma reset
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
