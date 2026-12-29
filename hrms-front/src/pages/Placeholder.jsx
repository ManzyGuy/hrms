import { useNavigate } from 'react-router-dom';

export default function Placeholder({ title }) {
  const navigate = useNavigate();
  return (
    <main className="min-h-screen bg-surface-container-low p-gutter-xl">
      <div className="max-w-[1120px] mx-auto">
        <button onClick={() => navigate('/portal')} className="mb-gutter-md font-label text-label-md text-royal-purple hover:underline">
          ← Back to portal
        </button>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-xl">
          <h1 className="font-display text-headline-lg text-on-surface">{title}</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-sm">Coming soon.</p>
        </div>
      </div>
    </main>
  );
}