export function Icon({ path, size = 24 }: { path: string; size?: number }) {
  return (
    <svg
      class="icon"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d={path} />
    </svg>
  )
}

export const icons = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  back: 'M14 5l-7 7 7 7',
  forward: 'M10 5l7 7-7 7',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  check: 'M5 13l4 4L19 7',
  remove: 'M6 6l12 12M18 6L6 18',
  grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01',
  turnLeft: 'M3 5v5h5M4.5 15a8 8 0 1 0 1.5-8.5L3 10',
  turnRight: 'M21 5v5h-5M19.5 15a8 8 0 1 1-1.5-8.5L21 10',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
}
