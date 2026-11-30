const prihlasenieForm = document.querySelector("#prihlasenieForm");
const vysledokEl = document.querySelector("#vysledok");

function zobrazSpravu(text, uspesna) {
  const sprava = document.createElement("p");
  sprava.textContent = text;
  sprava.style.color = uspesna ? "green" : "red";
  vysledokEl.replaceChildren(sprava);
}

function zobrazPouzivatela(pouzivatel) {
  vysledokEl.replaceChildren();

  const info = document.createElement("p");
  info.style.color = "green";
  info.textContent = `Prihlásený používateľ: ${pouzivatel.meno} (${pouzivatel.email})`;

  const odhlasitBtn = document.createElement("button");
  odhlasitBtn.type = "button";
  odhlasitBtn.className = "submit-btn";
  odhlasitBtn.textContent = "Odhlásiť sa";
  odhlasitBtn.addEventListener("click", async () => {
    odhlasitBtn.disabled = true;
    try {
      const odpoved = await fetch("/api/odhlasenie", { method: "POST" });
      if (!odpoved.ok) {
        throw new Error(`Chyba servera (${odpoved.status})`);
      }
      window.location.reload();
    } catch (error) {
      odhlasitBtn.disabled = false;
      zobrazSpravu(`Odhlásenie sa nepodarilo: ${error.message}`, false);
    }
  });

  vysledokEl.append(info, odhlasitBtn);
}

async function nacitajStavPrihlasenia() {
  try {
    const odpoved = await fetch("/api/me");
    if (!odpoved.ok) {
      throw new Error(`Chyba servera (${odpoved.status})`);
    }
    const data = await odpoved.json();
    if (data.prihlaseny && data.pouzivatel) {
      zobrazPouzivatela(data.pouzivatel);
    }
  } catch (error) {
    zobrazSpravu(`Stav prihlásenia sa nepodarilo načítať: ${error.message}`, false);
  }
}

if (prihlasenieForm) {
  prihlasenieForm.addEventListener("submit", async udalost => {
    udalost.preventDefault();
    vysledokEl.replaceChildren();

    const odoslat = prihlasenieForm.querySelector('button[type="submit"]');
    odoslat.disabled = true;
    try {
      const udaje = {
        email: document.querySelector("#email").value,
        heslo: document.querySelector("#heslo").value
      };
      const odpoved = await fetch("/api/prihlasenie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(udaje)
      });
      const data = await odpoved.json();
      if (!odpoved.ok) {
        throw new Error(data.sprava || `Chyba servera (${odpoved.status})`);
      }
      if (!data.pouzivatel) {
        throw new Error("Server nevrátil údaje používateľa.");
      }

      prihlasenieForm.reset();
      zobrazPouzivatela(data.pouzivatel);
      window.dispatchEvent(new Event("auth-state-changed"));
    } catch (error) {
      zobrazSpravu(`Prihlásenie sa nepodarilo: ${error.message}`, false);
    } finally {
      odoslat.disabled = false;
    }
  });
}

nacitajStavPrihlasenia();
