export default function Input({ type = 'text', value, onChange, placeholder = '', className = '', ...props }) {
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface focus:border-royal-purple focus:ring-royal-purple block w-full"
      {...props}
    />
  );
}