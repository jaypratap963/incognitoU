/** Static illustration of the chat screen (example conversation, not real users). */
export function PhoneMock() {
  const bubble = 'max-w-[78%] rounded-2xl px-3.5 py-2 text-[13px] font-medium leading-snug';
  return (
    <div className="relative mx-auto w-[270px] rounded-[2.4rem] border-[7px] border-ink bg-paper p-0 shadow-[0_30px_60px_-20px_rgba(70,34,127,.45)]" role="img" aria-label="Example of an incognitoU chat screen">
      <div className="flex items-center gap-2 rounded-t-[1.9rem] border-b border-line bg-white px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-iu-100 text-xs font-bold text-iu-800">QP</span>
        <div><p className="text-sm font-bold leading-tight">Quiet Panda</p><p className="text-[11px] text-ink/55">23h 10m left</p></div>
      </div>
      <div className="flex h-[330px] flex-col gap-2.5 bg-iu-50/60 px-3 py-4">
        <p className={`${bubble} self-start border border-line bg-white`}>hey! which semester are you in?</p>
        <p className={`${bubble} self-end bg-iu-700 text-white`}>5th. surviving on chai and deadlines</p>
        <p className={`${bubble} self-start border border-line bg-white`}>same 😂 any good series lately?</p>
        <p className={`${bubble} self-end bg-iu-700 text-white`}>just finished a thriller, no spoilers!</p>
        <div className="mt-auto flex gap-2">
          <span className="rounded-full border border-iu-200 bg-white px-3 py-1 text-[11px] font-bold text-iu-800">Keep going</span>
          <span className="rounded-full border border-iu-200 bg-white px-3 py-1 text-[11px] font-bold text-iu-800">Reveal</span>
        </div>
      </div>
      <div className="rounded-b-[1.9rem] border-t border-line bg-white px-3 py-2.5">
        <div className="rounded-full border border-line bg-paper px-3 py-1.5 text-xs text-ink/40">Type a message</div>
      </div>
    </div>
  );
}
