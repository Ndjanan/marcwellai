/** @type {import('tailwindcss').Config} */
// Identité visuelle = celle du site vitrine (apps/site/src/styles/wp.css) :
// vert #0F7A52 (survol #0B6342), marine #0A211B, fond #F5F8F7, bordures #DFE7E4, police Plus Jakarta Sans.
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // « brand » = couleur principale du site (--p). 700 = boutons (texte blanc dessus : contraste 5,3:1).
        brand: { 50: "#E8F5EF", 100: "#D3EDE0", 200: "#B5E0CC", 500: "#2E9D72", 600: "#188A5F", 700: "#0F7A52", 800: "#0B6342", 900: "#0C3B2E" },
        navy: { DEFAULT: "#0A211B", 800: "#14463A" },
        // On recale les gris sur ceux du site (texte #0F172A, secondaire #64708A, traits #DFE7E4) : toutes les pages suivent.
        slate: { 50: "#F5F8F7", 100: "#EDF2F0", 200: "#DFE7E4", 300: "#C6D3CE", 400: "#8B96AD", 500: "#64708A", 600: "#4E5B78", 700: "#25304A", 800: "#162038", 900: "#0F172A" }
      },
      fontFamily: { sans: ["Plus Jakarta Sans Variable", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"] },
      boxShadow: { soft: "0 8px 28px rgba(15,122,82,.09)", card: "0 4px 16px rgba(15,122,82,.05)" }
    }
  },
  plugins: []
};
