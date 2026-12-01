import { daysOpen, PHOTO_PRIVACY_NOTE, REPAIR_PHOTO_LIMITS, type RepairView } from '@galgalook/shared';
import { Camera, CheckCircle2, ImagePlus, Loader2, ShieldAlert, Wrench, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ApiError } from '../../api/http.ts';
import { useFinishRepair, useRepairPhoto, useStartRepair } from '../../api/repairs.ts';
import { useCan } from '../../auth/useCan.ts';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { useToast } from '../../components/toast-context.ts';
import { buttonClass } from '../../components/ui.ts';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { useIsPhone } from '../../lib/device.ts';
import { shrinkPhoto } from '../../lib/photos.ts';
import { repairDaysText } from './repairText.ts';
import { ActionButton } from '../assignments/ChairAssignmentActions.tsx';
import { DialogAlert, NoteField } from '../assignments/AssignmentFields.tsx';
import { focusFirstError } from '../../lib/focusError.ts';

/**
 * Photos for a repair step: on a phone "צילום" (straight from the camera) and
 * "בחירה מהגלריה"; on a computer "בחירת תמונות". Each photo is shrunk on the
 * device before it is sent; thumbnails can be removed. The privacy note is
 * always next to the buttons.
 */
function PhotoPicker({ photos, onChange }: { photos: string[]; onChange: (photos: string[]) => void }) {
  const phone = useIsPhone();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = REPAIR_PHOTO_LIMITS.maxPhotos - photos.length;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    const next = [...photos];
    try {
      for (const file of Array.from(files)) {
        if (next.length >= REPAIR_PHOTO_LIMITS.maxPhotos) {
          setError(`אפשר לצרף עד ${REPAIR_PHOTO_LIMITS.maxPhotos} תמונות.`);
          break;
        }
        next.push(await shrinkPhoto(file));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'לא ניתן לקרוא את התמונה.');
    } finally {
      onChange(next);
      setBusy(false);
      if (cameraRef.current) cameraRef.current.value = '';
      if (galleryRef.current) galleryRef.current.value = '';
    }
  };

  const input = (ref: React.RefObject<HTMLInputElement | null>, camera: boolean, label: string) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      multiple={!camera}
      // "capture" opens the camera directly on a phone; without it the phone offers the gallery too.
      {...(camera ? { capture: 'environment' as const } : {})}
      // Not shown and not focusable: the visible buttons above open it.
      hidden
      data-photo-input={label}
      onChange={(e) => void add(e.target.files)}
    />
  );

  return (
    <fieldset className="space-y-2">
      <legend className="font-medium text-navy-900">
        תמונות <span className="text-sm font-normal text-navy-600">(רשות, עד {REPAIR_PHOTO_LIMITS.maxPhotos})</span>
      </legend>
      <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-950 ring-1 ring-amber-200">
        <ShieldAlert aria-hidden="true" className="size-5 shrink-0" />
        {PHOTO_PRIVACY_NOTE}
      </p>
      <div className="flex flex-wrap gap-2">
        {phone ? (
          <button type="button" className={buttonClass('secondary')} disabled={busy || room <= 0} onClick={() => cameraRef.current?.click()}>
            <Camera aria-hidden="true" className="size-5" />
            צילום
          </button>
        ) : null}
        <button type="button" className={buttonClass('secondary')} disabled={busy || room <= 0} onClick={() => galleryRef.current?.click()}>
          <ImagePlus aria-hidden="true" className="size-5" />
          {phone ? 'בחירה מהגלריה' : 'בחירת תמונות'}
        </button>
        {input(cameraRef, true, 'camera')}
        {input(galleryRef, false, 'gallery')}
        {busy ? (
          <span role="status" className="inline-flex items-center gap-2 text-navy-700">
            <Loader2 aria-hidden="true" className="size-5 animate-spin" />
            מקטינים את התמונה…
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {photos.length ? (
        <ul aria-label="התמונות שנבחרו" className="flex flex-wrap gap-2">
          {photos.map((src, i) => (
            <li key={i} className="relative">
              <img src={src} alt={`תמונה ${i + 1}`} className="size-20 rounded-lg object-cover ring-1 ring-navy-200" />
              <button
                type="button"
                onClick={() => onChange(photos.filter((_, j) => j !== i))}
                className="absolute -end-2 -top-2 flex size-7 items-center justify-center rounded-full bg-white text-navy-900 shadow ring-1 ring-navy-200 hover:bg-red-50"
                aria-label={`הסרת תמונה ${i + 1}`}
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'הפעולה נכשלה. נסו שוב.');

/** "העברה לתיקון" (open) or "סיום תיקון – הכיסא תקין" (close): a note + photos. */
export function RepairDialog({ kind, chair, onClose }: { kind: 'open' | 'close'; chair: { id: string; assetCode: string }; onClose: () => void }) {
  const start = useStartRepair();
  const finish = useFinishRepair();
  const mutation = kind === 'open' ? start : finish;
  const toast = useToast();
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await mutation.mutateAsync({ wheelchairId: chair.id, input: { note, photos } });
      toast.show(kind === 'open' ? `הכיסא ${chair.assetCode} הועבר לתיקון` : `התיקון של ${chair.assetCode} הסתיים – הכיסא תקין`, 'success');
      onClose();
    } catch (e) {
      setError(errorText(e));
      focusFirstError();
    }
  };

  return (
    <Modal open onClose={onClose} title={kind === 'open' ? `העברת ${chair.assetCode} לתיקון` : `סיום תיקון של ${chair.assetCode}`} size="lg">
      <ModalBody className="space-y-4">
        <p className="text-navy-800">
          {kind === 'open'
            ? 'הכיסא יסומן "בתיקון". אם הוא משויך למטופל/ת – השיוך נשאר, ואי אפשר לשייך אותו למישהו אחר עד סיום התיקון.'
            : 'הכיסא יסומן "תקין". אם הוא משויך למטופל/ת – הוא נשאר אצלו/ה.'}
        </p>
        <NoteField label={kind === 'open' ? 'מה התקלה?' : 'מה תוקן?'} value={note} onChange={setNote} hint="ההערה תישמר בהיסטוריית התיקונים של הכיסא." />
        <PhotoPicker photos={photos} onChange={setPhotos} />
        <DialogAlert message={error} />
      </ModalBody>
      <ModalFooter>
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          ביטול
        </button>
        <button type="button" className={buttonClass('primary')} disabled={mutation.isPending} onClick={() => void submit()}>
          {mutation.isPending ? 'שומרים…' : kind === 'open' ? 'העברה לתיקון' : 'סיום תיקון'}
        </button>
      </ModalFooter>
    </Modal>
  );
}

/**
 * The chair page of a chair in repair (decided 2026-12-01): ONE clear box under the title –
 * "הכיסא בתיקון", the fault, how many days, who opened it, and "סיום תיקון" inside it
 * (chairs.edit only). The title itself no longer says "בתיקון"; only the status tag does.
 */
export function OpenRepairBox({
  chair,
  repairs,
}: {
  chair: { id: string; assetCode: string; condition: 'ready' | 'in_repair'; lifecycle: 'active' | 'retired' };
  repairs: RepairView[];
}) {
  const canEdit = useCan('chairs.edit');
  const [closing, setClosing] = useState(false);
  if (chair.condition !== 'in_repair' || chair.lifecycle === 'retired') return null;
  const repair = repairs.find((r) => !r.closedAt) ?? null;
  return (
    <section aria-labelledby="open-repair-title" data-open-repair className="mb-6 space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
      <h2 id="open-repair-title" className="flex items-center gap-2 text-xl font-bold text-amber-950">
        <Wrench aria-hidden="true" className="size-6 shrink-0" />
        הכיסא בתיקון
      </h2>
      {repair ? (
        <>
          <p className="text-lg text-navy-950">
            <span className="font-semibold">התקלה: </span>
            {repair.faultNote ?? 'לא נכתב תיאור.'}
          </p>
          <p className="text-navy-800">
            <strong className="text-amber-900">{repairDaysText(daysOpen(repair.openedAt))}</strong> · נפתח על ידי {repair.openedBy}{' '}
            <span className="whitespace-nowrap">
              · <span className="ltr-nums">{formatDate(repair.openedAt)}</span>
            </span>
          </p>
        </>
      ) : null}
      {canEdit ? (
        <div className="pt-1">
          <button type="button" className={buttonClass('primary')} onClick={() => setClosing(true)}>
            <CheckCircle2 aria-hidden="true" className="size-5" />
            סיום תיקון
          </button>
        </div>
      ) : null}
      {closing ? <RepairDialog kind="close" chair={chair} onClose={() => setClosing(false)} /> : null}
    </section>
  );
}

/**
 * "העברה לתיקון" for a ready chair. Only with chairs.edit (not shown otherwise).
 * A chair in repair has its "סיום תיקון" button inside `OpenRepairBox`.
 */
export function ChairRepairActions({ chair }: { chair: { id: string; assetCode: string; condition: 'ready' | 'in_repair'; lifecycle: 'active' | 'retired' } }) {
  const allowed = useCan('chairs.edit');
  const [open, setOpen] = useState(false);
  if (!allowed || chair.lifecycle === 'retired' || chair.condition !== 'ready') return null;
  return (
    <>
      <ActionButton icon={<Wrench aria-hidden="true" className="size-5" />} label="העברה לתיקון" blocked={null} onClick={() => setOpen(true)} />
      {open ? <RepairDialog kind="open" chair={chair} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** A small photo that opens large on click (loaded on its own, only for logged-in users). */
function PhotoThumb({ id, label }: { id: string; label: string }) {
  const photo = useRepairPhoto(id);
  const [big, setBig] = useState(false);
  if (photo.isPending) return <span className="flex size-20 items-center justify-center rounded-lg bg-navy-50"><Loader2 aria-hidden="true" className="size-5 animate-spin text-navy-400" /></span>;
  if (photo.isError) return <span className="flex size-20 items-center justify-center rounded-lg bg-navy-50 text-xs text-navy-500">שגיאה</span>;
  return (
    <>
      <button type="button" onClick={() => setBig(true)} className="rounded-lg focus-visible:outline-2 focus-visible:outline-teal-600" aria-label={`הגדלת ${label}`}>
        <img src={photo.data.dataUrl} alt={label} className="size-20 rounded-lg object-cover ring-1 ring-navy-200" />
      </button>
      {big ? (
        <Modal open onClose={() => setBig(false)} title={label} size="lg">
          <ModalBody>
            <img src={photo.data.dataUrl} alt={label} className="mx-auto max-h-[70dvh] rounded-lg object-contain" />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('primary')} onClick={() => setBig(false)} data-autofocus>
              סגירה
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}

/** "היסטוריית תיקונים" on the chair page (computers). */
export function RepairHistory({ repairs }: { repairs: RepairView[] }) {
  if (repairs.length === 0) return <p className="text-navy-600">לא נרשמו תיקונים לכיסא זה.</p>;
  return (
    <ul className="divide-y divide-navy-100">
      {repairs.map((r) => {
        const opened = r.photos.filter((p) => p.stage === 'opened');
        const closed = r.photos.filter((p) => p.stage === 'closed');
        return (
          <li key={r.id} className="space-y-2 py-3">
            <p className="font-medium text-navy-900">
              {r.closedAt ? 'תוקן' : <strong className="text-amber-800">בתיקון עכשיו</strong>}
              {' · '}
              <span className="ltr-nums">{formatDateTime(r.openedAt)}</span>
              {r.closedAt ? (
                <>
                  {' – '}
                  <span className="ltr-nums">{formatDateTime(r.closedAt)}</span>
                </>
              ) : null}
            </p>
            <p className="text-sm text-navy-700">
              נפתח על ידי {r.openedBy}
              {r.faultNote ? <> · התקלה: {r.faultNote}</> : null}
            </p>
            {opened.length ? (
              <ul aria-label="תמונות מפתיחת התיקון" className="flex flex-wrap gap-2">
                {opened.map((p, i) => (
                  <li key={p.id}>
                    <PhotoThumb id={p.id} label={`תמונה ${i + 1} מפתיחת התיקון`} />
                  </li>
                ))}
              </ul>
            ) : null}
            {r.closedAt ? (
              <p className="text-sm text-navy-700">
                נסגר על ידי {r.closedBy}
                {r.fixNote ? <> · מה תוקן: {r.fixNote}</> : null}
              </p>
            ) : null}
            {closed.length ? (
              <ul aria-label="תמונות מסיום התיקון" className="flex flex-wrap gap-2">
                {closed.map((p, i) => (
                  <li key={p.id}>
                    <PhotoThumb id={p.id} label={`תמונה ${i + 1} מסיום התיקון`} />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
