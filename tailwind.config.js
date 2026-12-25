/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        sumi: "#14110f",
        washi: "#f2ede2",
        emerald: { cloth: "#0b4936", deep: "#072e22", glow: "#43d996" },
        foil: "#d4ae58",
        amber: "#e8a65a",
        shu: "#b93824"
      },
      fontFamily: {
        display: ['"Syne"', '"Zen Kaku Gothic New"', "sans-serif"],
        kanji: ['"Dela Gothic One"', '"Zen Kaku Gothic New"', "sans-serif"],
        editorial: ['"Instrument Serif"', "Georgia", "serif"],
        ui: ['"Zen Kaku Gothic New"', "system-ui", "sans-serif"],
        label: ['"Shantell Sans"', '"Zen Kaku Gothic New"', "system-ui", "sans-serif"]
      }
    }
  },
  plugins: []
};
