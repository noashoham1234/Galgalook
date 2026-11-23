import { Link } from 'react-router';
import { EmptyState } from '../components/States.tsx';
import { buttonClass } from '../components/ui.ts';

export function NotFoundPage() {
  return (
    <EmptyState
      title="העמוד לא נמצא"
      description="ייתכן שהקישור שגוי או שהעמוד הועבר."
      action={
        <Link to="/" className={buttonClass('primary')}>
          חזרה ללוח הבקרה
        </Link>
      }
    />
  );
}
