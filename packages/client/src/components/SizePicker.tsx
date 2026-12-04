import { HEX_SIZES } from '@hexaflex/engine';

export function SizePicker({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label="Board size">
      {HEX_SIZES.map(size => (
        // biome-ignore lint/a11y/useSemanticElements: styled segmented control with full radio ARIA semantics
        <button
          key={size}
          type="button"
          role="radio"
          aria-checked={value === size}
          className={value === size ? 'is-active' : undefined}
          onClick={() => onChange(size)}
        >
          {size}×{size}
        </button>
      ))}
    </div>
  );
}
