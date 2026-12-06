import { transliterateHebrewName } from '@galgalook/shared';
import { useRef, useState, type FormEvent } from 'react';
import { useCatalogs } from '../../api/hooks.ts';
import { Field } from '../../components/Field.tsx';
import { Modal, ModalBody, ModalFooter, modalFormClass } from '../../components/Modal.tsx';
import { buttonClass, inputClass } from '../../components/ui.ts';
import { focusFirstError } from '../../lib/focusError.ts';
import type { ManualLabel } from '../../labels/manualLabels.ts';

type Part = 'lastName' | 'firstName';
const EN: Record<Part, 'lastNameEn' | 'firstNameEn'> = { lastName: 'lastNameEn', firstName: 'firstNameEn' };

/**
 * "מדבקה ידנית" (2026-12-06): last and first name in Hebrew (the English follows automatically, like
 * in the patient form, until typed by hand), a department and – optionally – accessories. Only for
 * printing: nothing is sent or saved.
 */
export function ManualLabelDialog({ onAdd, onClose }: { onAdd: (label: Omit<ManualLabel, 'key'>) => void; onClose: () => void }) {
  const catalogs = useCatalogs();
  const [values, setValues] = useState({ lastName: '', firstName: '', lastNameEn: '', firstNameEn: '', departmentName: '' });
  const [accessories, setAccessories] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // English parts typed by hand are never overwritten.
  const typedEn = useRef<Record<string, boolean>>({});

  const setHebrew = (part: Part, value: string) => {
    setValues((v) => ({ ...v, [part]: value, ...(typedEn.current[EN[part]] ? {} : { [EN[part]]: transliterateHebrewName(value) }) }));
    setErrors((e) => ({ ...e, [part]: '' }));
  };
  const setEnglish = (part: 'lastNameEn' | 'firstNameEn', value: string) => {
    typedEn.current[part] = value.trim() !== '';
    setValues((v) => ({ ...v, [part]: value }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!values.lastName.trim()) next.lastName = 'יש להזין שם משפחה';
    if (!values.firstName.trim()) next.firstName = 'יש להזין שם פרטי';
    if (!values.departmentName) next.departmentName = 'יש לבחור מחלקה';
    setErrors(next);
    if (Object.keys(next).length) return focusFirstError();
    onAdd({ ...values, accessories });
    onClose();
  };

  const departments = (catalogs.data?.departments ?? []).filter((d) => d.active);
  const accessoryOptions = (catalogs.data?.accessories ?? []).filter((a) => a.active);
  const text = (key: keyof typeof values, label: string, onChange: (v: string) => void, extra: { required?: boolean; hint?: string; ltr?: boolean; autoFocus?: boolean } = {}) => (
    <Field label={label} required={extra.required} hint={extra.hint} error={errors[key] || undefined}>
      {(p) => (
        <input
          {...p}
          value={values[key]}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass}
          dir={extra.ltr ? 'ltr' : undefined}
          autoComplete="off"
          data-autofocus={extra.autoFocus || undefined}
        />
      )}
    </Field>
  );

  return (
    <Modal open onClose={onClose} title="מדבקה ידנית">
      <form onSubmit={submit} noValidate className={modalFormClass}>
        <ModalBody className="space-y-4 pt-2">
          <p className="text-sm text-navy-700">רק להדפסה – השם לא נשמר במערכת.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {text('lastName', 'שם משפחה', (v) => setHebrew('lastName', v), { required: true, autoFocus: true })}
            {text('firstName', 'שם פרטי', (v) => setHebrew('firstName', v), { required: true })}
            {text('lastNameEn', 'שם משפחה באנגלית', (v) => setEnglish('lastNameEn', v), { hint: 'מתמלא אוטומטית – אפשר לתקן', ltr: true })}
            {text('firstNameEn', 'שם פרטי באנגלית', (v) => setEnglish('firstNameEn', v), { hint: 'מתמלא אוטומטית – אפשר לתקן', ltr: true })}
          </div>
          <Field label="מחלקה" required error={errors.departmentName || undefined}>
            {(p) => (
              <select
                {...p}
                value={values.departmentName}
                onChange={(e) => {
                  setValues((v) => ({ ...v, departmentName: e.target.value }));
                  setErrors((er) => ({ ...er, departmentName: '' }));
                }}
                className={inputClass}
              >
                <option value="">בחירת מחלקה</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {accessoryOptions.length ? (
            <fieldset data-manual-accessories>
              <legend className="mb-2 font-medium text-navy-900">ציוד נלווה (רשות)</legend>
              <div className="flex flex-wrap gap-2">
                {accessoryOptions.map((a) => (
                  <label key={a.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-navy-200 px-3">
                    <input
                      type="checkbox"
                      className="size-5 accent-teal-700"
                      checked={accessories.includes(a.name)}
                      onChange={(e) => setAccessories((list) => (e.target.checked ? [...list, a.name] : list.filter((n) => n !== a.name)))}
                    />
                    {a.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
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
