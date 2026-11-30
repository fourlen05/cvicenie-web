const infoEl = document.getElementById("vystupInfo");
const theadEl = document.getElementById("vystupHead");
const tbodyEl = document.getElementById("vystupBody");
const ulozenyVystupKluc = "poslednyVystup";

async function nacitajVystup(typ, nazovZostavy) {
  theadEl.replaceChildren();
  tbodyEl.replaceChildren();
  infoEl.textContent = `Načítavam zostavu: ${nazovZostavy}...`;

  try {
    localStorage.setItem(ulozenyVystupKluc, JSON.stringify({ typ, nazovZostavy }));
    const odpoved = await fetch(`/api/vystupy/${encodeURIComponent(typ)}`);
    if (!odpoved.ok) {
      const chyba = await odpoved.text();
      throw new Error(chyba || `Chyba servera (${odpoved.status})`);
    }

    const data = await odpoved.json();
    if (!Array.isArray(data)) {
      throw new Error("Server vrátil neočakávaný formát údajov.");
    }

    infoEl.textContent = `Zostava: ${nazovZostavy} | Počet záznamov: ${data.length}`;
    if (data.length === 0) return;

    const stlpce = Object.keys(data[0]);
    const riadokHlavicky = document.createElement("tr");
    for (const stlpec of stlpce) {
      const bunka = document.createElement("th");
      bunka.textContent = stlpec;
      riadokHlavicky.appendChild(bunka);
    }
    theadEl.appendChild(riadokHlavicky);

    for (const zaznam of data) {
      const riadok = document.createElement("tr");
      for (const stlpec of stlpce) {
        const bunka = document.createElement("td");
        bunka.textContent = zaznam[stlpec] === null ? "NULL" : String(zaznam[stlpec]);
        riadok.appendChild(bunka);
      }
      tbodyEl.appendChild(riadok);
    }
  } catch (error) {
    infoEl.textContent = `Zostavu sa nepodarilo načítať: ${error.message}`;
  }
}

const tlacidla = Array.from(document.querySelectorAll("#vystupyTlacidla button"));
for (const tlacidlo of tlacidla) {
  tlacidlo.addEventListener("click", () => {
    nacitajVystup(tlacidlo.dataset.typ, tlacidlo.textContent.trim());
  });
}

const ulozenyVystup = localStorage.getItem(ulozenyVystupKluc);
if (ulozenyVystup) {
  try {
    const { typ } = JSON.parse(ulozenyVystup);
    const tlacidlo = tlacidla.find(item => item.dataset.typ === typ);
    if (!tlacidlo) throw new Error("Uložený typ zostavy neexistuje.");
    nacitajVystup(typ, tlacidlo.textContent.trim());
  } catch (error) {
    localStorage.removeItem(ulozenyVystupKluc);
    infoEl.textContent = `Predchádzajúcu zostavu sa nepodarilo obnoviť: ${error.message}`;
  }
}
