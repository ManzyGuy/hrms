export default function Card({ children, className = '', ...props }) {
  const base = 'bg-surface-container-lowest border border-outline-variant rounded-lg';
  const padded = 'p-gutter-lg';
  return (
    <div className={`${base} ${padded} ${className}`} {...props}>
      {children}
    </div>
  );
}