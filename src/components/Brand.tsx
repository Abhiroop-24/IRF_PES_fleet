import logo from '../assets/pes-university.png';

/** The university logo on white, as it is not drawn for dark backgrounds, with the project name beside it. */
export function Brand() {
  return (
    <div className="flex shrink-0 items-center self-stretch">
      <span className="flex items-center self-stretch bg-white px-4 py-1.5">
        <img src={logo} alt="PES University" className="h-9 w-auto" />
      </span>
      <strong className="hidden pl-4 text-[18px] sm:inline">SHRS</strong>
    </div>
  );
}
