export default function Card({ children, className = '', ...props }) {
  return (
    <div className={`bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg ${className}`} {...props}>
      {children}
    </div>
  );
}