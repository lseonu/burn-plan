/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/web/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: { DEFAULT: '#f5b942', soft: '#f5b94233' },
        teamA: { DEFAULT: '#0ea5e9', soft: '#0ea5e926' },
        teamB: { DEFAULT: '#ec4899', soft: '#ec489926' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
