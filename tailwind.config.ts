import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        iu: {
          50: '#f6f2ff', 100: '#ece5ff', 200: '#d9cbff', 300: '#bfa6fb', 400: '#a37df5',
          500: '#8b57ec', 600: '#7a3ddc', 700: '#6a2fc4', 800: '#5826a1', 900: '#47227f', 950: '#2a1250',
        },
        ink: '#17122b',
        paper: '#faf8ff',
        line: '#e9e3f5',
        coral: '#f43f5e',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: { soft: '0 1px 2px rgba(23,18,43,.04), 0 8px 24px -12px rgba(70,34,127,.18)' },
    },
  },
  plugins: [],
};
export default config;
