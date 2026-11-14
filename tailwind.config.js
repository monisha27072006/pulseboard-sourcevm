/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        base: '#F5F6FB',
        surface: '#FFFFFF',
        surface2: '#F1F2FA',
        border: '#E8E9F3',
        muted: '#6B7280',
        text: '#111827',
        sidebar: '#141B2E',
        pulse: {
          DEFAULT: '#6366F1',
          dim: '#E0E1FB',
        },
        warn: '#F59E0B',
        crit: '#EF4444',
        info: '#8B5CF6',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        body: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.08)',
      },
    },
  },
  plugins: [],
};