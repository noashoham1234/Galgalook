import { useState } from 'react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { buttonClass } from '../../components/ui.ts';

/**
 * Where a whole-institution stocktake is counted now (2026-12-08, revised): only the name of the
 * department or storage room as a heading, and next to it "החלפת מחלקה", which opens the list of
 * departments and storage rooms at once (one tap chooses). On the stocktake page and in the scanner.
 */
export function CountPlace({
  places,
  value,
  onChange,
}: {
  places: ReadonlyArray<{ id: string; name: string; type?: 'department' | 'storage' }>;
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = places.find((p) => p.id === value);
  const groups = [
    { title: 'מחלקות', items: places.filter((p) => p.type !== 'storage') },
    { title: 'מחסנים', items: places.filter((p) => p.type === 'storage') },
  ].filter((g) => g.items.length);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3" data-count-current={current?.name ?? ''}>
      <h2 className={`text-2xl font-bold ${current ? 'text-navy-950' : 'text-navy-500'}`}>{current ? current.name : 'לא נבחר מקום'}</h2>
      <button type="button" className={buttonClass(current ? 'secondary' : 'primary')} onClick={() => setOpen(true)}>
        {current ? 'החלפת מחלקה' : 'בחירת מחלקה'}
      </button>
      {open ? (
        <Modal open onClose={() => setOpen(false)} title="איפה סופרים עכשיו?">
          <ModalBody className="space-y-4 pt-2">
            {groups.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <h3 className="mb-2 font-semibold text-navy-700">{g.title}</h3>
                <ul className="grid grid-cols-2 gap-2">
                  {g.items.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-pressed={p.id === value}
                        className={`min-h-12 w-full rounded-lg border-2 px-3 text-start font-medium ${
                          p.id === value ? 'border-teal-700 bg-teal-50 text-teal-950' : 'border-navy-200 bg-white text-navy-900 hover:bg-navy-50'
                        }`}
                        onClick={() => {
                          onChange(p.id);
                          setOpen(false);
                        }}
                        data-count-option={p.name}
                      >
                        {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </ModalBody>
          <ModalFooter>
            <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
              ביטול
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </div>
  );
}
