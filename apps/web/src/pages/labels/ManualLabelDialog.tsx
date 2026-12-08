import { useState, type FormEvent } from 'react';
import { useCatalogs } from '../../api/hooks.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import type { ManualLabel } from '../../labels/manualLabels.ts';

/**
 * "מדבקה ידנית" (2026-12-08): two free Hebrew lines – "שורה ראשונה" (printed as the Hebrew name),
 * "שורה שנייה" (optional, printed where the English name goes) – and the department (the strip at the
 * top). No accessories, no transliteration. Only for printing: nothing is sent or saved.
 */
export function ManualLabelDialog({ onAdd, onClose }: { onAdd: (label: Omit<ManualLabel, 'key'>) => void; onClose: () => void }) {
  const catalogs = useCatalogs();
  const [values, setValues] = useState({ firstLine: '', secondLine: '', departmentName: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof values, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!values.firstLine.trim()) next.firstLine = 'יש להזין את השורה הראשונה';
    if (!values.departmentName) next.departmentName = 'יש לבחור מחלקה';
    setErrors(next);
    if (Object.keys(next).length) return focusFirstError();
    onAdd(values);
    onClose();
  };

  const departments = (catalogs.data?.departments ?? []).filter((d) => d.active);
  return (
    <Modal open onClose={onClose} title="מדבקה ידנית">
      <form onSubmit={submit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          <p className="text-sm text-navy-700">רק להדפסה – הטקסט לא נשמר במערכת.</p>
          <Field label="שורה ראשונה" required hint="מודפסת גדולה, במקום השם" error={errors.firstLine || undefined}>
            {(p) => <input {...p} value={values.firstLine} onChange={(e) => set('firstLine', e.target.value)} className={inputClass} autoComplete="off" data-autofocus />}
          </Field>
          <Field label="שורה שנייה" hint="רשות – מודפסת מתחת, במקום השם באנגלית" error={errors.secondLine || undefined}>
            {(p) => <input {...p} value={values.secondLine} onChange={(e) => set('secondLine', e.target.value)} className={inputClass} autoComplete="off" />}
          </Field>
          <Field label="מחלקה" required error={errors.departmentName || undefined}>
            {(p) => (
              <select {...p} value={values.departmentName} onChange={(e) => set('departmentName', e.target.value)} className={inputClass}>
                <option value="">בחירת מחלקה</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </ModalBody>
        <ModalFooter>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className={buttonClass('primary')}>
            הוספה להדפסה
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
