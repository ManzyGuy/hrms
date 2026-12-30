import { useNavigate } from 'react-router-dom';
import Button from './ui/Button';

export default function AccessDenied() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center justify-center text-center gap-gutter-md py-gutter-xl">
      <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center">
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">lock</span>
      </div>
      <div className="flex flex-col gap-gutter-xs max-w-[480px]">
        <h1 className="font-display text-display-lg text-on-surface">Access denied</h1>
        <p className="font-body text-body-md text-on-surface-variant" role="alert">
          You do not have permission to open this screen. Ask your administrator if you need access.
        </p>
      </div>
      <Button variant="secondary" onClick={() => navigate('/portal')}>
        Back to Portal
      </Button>
    </div>
  );
}
