/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'var(--color-primary, #1e3a8a)',
        secondary: 'var(--color-secondary, #0f172a)',
        accent: 'var(--color-accent, #d97706)',
      },
    },
  },
  plugins: [],
};
