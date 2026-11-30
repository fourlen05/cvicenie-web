function loadTopbar() {
    fetch('topbar.html')
        .then(response => {
            if (!response.ok) {
                throw new Error(`Chyba pri nacitani navigacie (${response.status})`);
            }
            return response.text();
        })
        .then(data => {
            const container = document.getElementById('topbar-container');
            if (container) {
                container.innerHTML = data;
                const currentPath = window.location.pathname;
                const pageName = currentPath.split('/').pop() || 'index.html'; 
                const links = container.querySelectorAll('.topbar a');
                links.forEach(link => {
                    if (link.getAttribute('href') === pageName) {
                        link.classList.add('active');
                    }
                });
                inicializujTemu();
                inicializujStavPrihlasenia();
            }
        })
        .catch(error => console.error('Error loading topbar:', error));
}

function inicializujTemu() {
    const temaBtn = document.getElementById('temaBtn');
    const ulozenaTema = localStorage.getItem('tema');

    if (ulozenaTema === 'dark') {
        document.body.classList.add('dark-mode');
    }
    if (!temaBtn) return;

    temaBtn.textContent = document.body.classList.contains('dark-mode')
        ? 'Svetlý režim'
        : 'Tmavý režim';
    temaBtn.addEventListener('click', () => {
        document.body.classList.toggle('dark-mode');
        const jeTmavy = document.body.classList.contains('dark-mode');
        localStorage.setItem('tema', jeTmavy ? 'dark' : 'light');
        temaBtn.textContent = jeTmavy ? 'Svetlý režim' : 'Tmavý režim';
    });
}

function inicializujStavPrihlasenia() {
    const stavEl = document.getElementById('stavPrihlasenia');
    if (!stavEl) return;

    fetch('/api/me')
        .then(response => {
            if (!response.ok) {
                throw new Error(`Chyba servera (${response.status})`);
            }
            return response.json();
        })
        .then(data => {
            stavEl.replaceChildren();

            if (!data.prihlaseny || !data.pouzivatel) {
                const odkaz = document.createElement('a');
                odkaz.href = 'prihlasenie.html';
                odkaz.textContent = 'Neprihlásený';
                stavEl.appendChild(odkaz);
                return;
            }

            const meno = document.createElement('span');
            meno.textContent = `Prihlásený: ${data.pouzivatel.meno}`;
            const odhlasitBtn = document.createElement('button');
            odhlasitBtn.type = 'button';
            odhlasitBtn.textContent = 'Odhlásiť';
            odhlasitBtn.addEventListener('click', async () => {
                odhlasitBtn.disabled = true;
                try {
                    const response = await fetch('/api/odhlasenie', { method: 'POST' });
                    if (!response.ok) {
                        throw new Error(`Chyba servera (${response.status})`);
                    }
                    window.location.reload();
                } catch (error) {
                    console.error('Odhlasenie sa nepodarilo:', error);
                    odhlasitBtn.disabled = false;
                }
            });
            stavEl.append(meno, odhlasitBtn);
        })
        .catch(error => {
            console.error('Nepodarilo sa nacitat stav prihlasenia:', error);
            stavEl.textContent = 'Stav prihlásenia sa nepodarilo načítať.';
        });
}

window.addEventListener('auth-state-changed', inicializujStavPrihlasenia);


document.addEventListener('DOMContentLoaded', () => {
    loadTopbar();

  
    const clickBtn = document.getElementById('click-btn');
    const clickMessage = document.getElementById('click-message');
    
    if (clickBtn && clickMessage) {
        clickBtn.addEventListener('click', () => {
            clickMessage.textContent = "You clicked the button!";
        });
    }

   
    const nameInput = document.getElementById('name-input');
    const greetingName = document.getElementById('greeting-name');
    
    if (nameInput && greetingName) {
        nameInput.addEventListener('input', () => {
            const enteredText = nameInput.value.trim();
            greetingName.textContent = enteredText !== '' ? enteredText : "Guest";
        });
    }
});