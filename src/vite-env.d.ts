/// <reference types="vite/client" />
interface Window {
  yeekWindow?: {
    minimize: () => void
    toggleMaximize: () => void
    close: () => void
  }
}