import '../styles/lanterns.css';

export function FloatingLanterns() {
  return (
    <div className="lanterns" aria-hidden="true">
      {(['left', 'right'] as const).map((side) => (
        <div className={`lantern-float lantern-${side}`} key={side}>
          <div className="lantern-swing">
            <img src="/sakura-lantern.webp" alt="" width="132" height="222" decoding="async" />
          </div>
        </div>
      ))}
    </div>
  );
}
