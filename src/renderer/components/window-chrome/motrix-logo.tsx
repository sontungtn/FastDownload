import { ChevronDownIcon } from '@renderer/components/icons'

export function MotrixLogo() {
  return (
    <>
      <img
        aria-hidden="true"
        alt=""
        data-slot="motrix-menu-logo"
        src="./app-icon.png"
        draggable={false}
        className="size-[18px] shrink-0 select-none"
      />
      <span className="truncate font-semibold text-[13px] text-foreground">
        FastDownload
      </span>
      <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0" />
    </>
  )
}
