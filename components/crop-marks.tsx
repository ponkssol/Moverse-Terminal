export function CropMarks({ inset = "6px" }: { inset?: string }) {
  const arm = "pointer-events-none absolute size-2 border-[#a7a79f]/45";
  return (
    <>
      <span className={`${arm} border-t-[0.5px] border-l-[0.5px]`} style={{ top: inset, left: inset }} />
      <span className={`${arm} border-t-[0.5px] border-r-[0.5px]`} style={{ top: inset, right: inset }} />
      <span className={`${arm} border-b-[0.5px] border-l-[0.5px]`} style={{ bottom: inset, left: inset }} />
      <span className={`${arm} border-r-[0.5px] border-b-[0.5px]`} style={{ bottom: inset, right: inset }} />
    </>
  );
}
