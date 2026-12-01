/** @type {import('tailwindcss').Config} */
// リポジトリのルートに置く。全ページ共通の正本（旧インライン設定から移行済み）。
module.exports = {
  content: [
    "./html/**/*.html",
    "./html/js/**/*.js",
    "./html/articles/**/*.md",
    "./html/config/*.json",
    "./html/*.json",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        brand: '#fca73f',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
