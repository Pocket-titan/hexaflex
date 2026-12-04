/** "HEXAFLEX" with the two X's in the player colours, a nod to the tix.tax logo. */
export function Logo({ small = false }: { small?: boolean }) {
  return (
    <h1 className={`logo${small ? ' logo--small' : ''}`} aria-label="Hexaflex">
      <span aria-hidden>
        HE<span className="logo__x logo__x--red">X</span>AFLE<span className="logo__x logo__x--blue">X</span>
      </span>
    </h1>
  );
}
