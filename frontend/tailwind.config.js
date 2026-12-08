/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forge: {
          bg: '#101418',
          secondary: '#171D23',
          surface: '#202830',
          card: '#252E37',
          cyan: '#00D5FF',
          cyanDark: '#00A9CC',
          orange: '#FF8A32',
          green: '#32D583',
          yellow: '#F5B942',
          red: '#F04438',
          text: '#F3F6F8',
          muted: '#9BAAB6',
          border: '#34414C',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
