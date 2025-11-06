/* ------------------------------------------------------------------
   Pax Dei Crafting Calculator (v3.0) – Vercel version
   – Loads recipes.json / resource‑prices.json (static fallback)
   – Persists changes via Vercel Serverless Functions + KV store
   ------------------------------------------------------------------ */

document.addEventListener('DOMContentLoaded', () => {
    /* --------------------------------------------------------------
       UI references
       -------------------------------------------------------------- */
    const unitInputs = Array.from(document.querySelectorAll('.unit-cost'));
    const qtyInputs = Array.from(document.querySelectorAll('.qty'));
    const resetBtn = document.getElementById('reset');
    const grandTotalEl = document.getElementById('grand-total');
    const totalItemsEl = document.getElementById('total-items');
    const totalGoldEl = document.getElementById('total-gold');

    const recipeSelect = document.getElementById('recipe-select');
    const recipeCountInput = document.getElementById('recipe-count');
    const categorySelect = document.getElementById('category-select');

    // Resource‑price editor UI
    const resourceTableBody = document.querySelector('#resource-table tbody');

    // New‑recipe form UI
    const newRecipeForm = document.getElementById('new-recipe-form');
    const addIngredientBtn = document.getElementById('add-ingredient');
    const ingredientsList = document.getElementById('ingredients-list');
    const cancelRecipeBtn = document.getElementById('cancel-recipe');

    /* --------------------------------------------------------------
       Global data containers
       -------------------------------------------------------------- */
    const RECIPES = {};               // flat map: recipeId → recipe object
    let ALL_RECIPES = {};             // whole JSON tree (category → array)

    // Resource‑price data: name → { stackSize, cost }
    const RESOURCE_PRICES = {};

    /* --------------------------------------------------------------
       Utility helpers
       -------------------------------------------------------------- */
    const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);
    const parseNum = v => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? n : 0;
    };

    /* --------------------------------------------------------------
       1️⃣  Core helpers – gather‑only detection, recursion, cost
       -------------------------------------------------------------- */
    function isGatherable(name) {
        const slug = slugify(name);
        return !(slug in RECIPES);
    }

    function goldPerItem(name) {
        const entry = RESOURCE_PRICES[name];
        if (!entry) return 0;
        const stackSize = Number(entry.stackSize) ||
            (isGatherable(name) ? 100 : 1);
        const stackCost = Number(entry.cost) || 0;
        return stackCost / stackSize;
    }

    function computeRecipeCost(recipeId, amount = 1) {
        const rec = RECIPES[recipeId];
        if (!rec) return 0;

        const multiplier = amount / rec.produces;
        let total = 0;

        rec.ingredients.forEach(ing => {
            const qty = (Number(ing.qty) || 0) * multiplier;
            const ingName = ing.name.trim();
            if (!ingName) return;

            const subId = slugify(ingName);
            if (RECIPES[subId]) {
                total += computeRecipeCost(subId, qty);
            } else {
                total += goldPerItem(ingName) * qty;
            }
        });
        return total;
    }

    // --------------------------------------------------------------
    // Helpers that collect raw leaves / all ingredient names
    // --------------------------------------------------------------
    function collectRawResourcesFromRecipe(recipeId, acc = new Set()) {
        const rec = RECIPES[recipeId];
        if (!rec) return acc;
        rec.ingredients.forEach(ing => {
            const name = ing.name?.trim();
            if (!name) return;
            const subId = slugify(name);
            if (RECIPES[subId]) collectRawResourcesFromRecipe(subId, acc);
            else acc.add(name);
        });
        return acc;
    }

    function collectAllIngredientNames(recipeId, acc = new Set()) {
        const rec = RECIPES[recipeId];
        if (!rec) return acc;
        rec.ingredients.forEach(ing => {
            const name = ing.name?.trim();
            if (!name) return;
            acc.add(name);
            const subId = slugify(name);
            if (RECIPES[subId]) collectAllIngredientNames(subId, acc);
        });
        return acc;
    }

    // --------------------------------------------------------------
    // Refresh derived costs for sub‑recipes
    // --------------------------------------------------------------
    let currentRecipeId = null;

    function refreshDerivedRecipePrices() {
        if (!currentRecipeId) return;
        const needed = collectAllIngredientNames(currentRecipeId);
        needed.forEach(name => {
            const subId = slugify(name);
            if (RECIPES[subId]) {
                const cost = computeRecipeCost(subId, 1);
                RESOURCE_PRICES[name] = { stackSize: 1, cost };
            }
        });
    }

    // --------------------------------------------------------------
    // Build / rebuild the resource‑price table (limited to a recipe)
    // --------------------------------------------------------------
    function rebuildResourceTable(onlyNames = null) {
        resourceTableBody.innerHTML = '';

        const keys = onlyNames
            ? Array.from(onlyNames).filter(k => RESOURCE_PRICES[k])
            : Object.keys(RESOURCE_PRICES);

        if (keys.length === 0) {
            resourceTableBody.appendChild(createResourceRow());
            return;
        }

        keys.sort().forEach(name => {
            const { stackSize = isGatherable(name) ? 100 : 1, cost = 0 } = RESOURCE_PRICES[name];
            resourceTableBody.appendChild(createResourceRow(name, stackSize, cost));
        });
    }

    /**
     * Sync the price table to the currently‑selected recipe.
     */
    function syncResourceTableToRecipe(recipeId) {
        // 1️⃣ raw leaves
        const rawSet = collectRawResourcesFromRecipe(recipeId);
        rawSet.forEach(name => {
            if (!RESOURCE_PRICES[name]) {
                RESOURCE_PRICES[name] = { stackSize: 100, cost: 0 };
            }
        });

        // 2️⃣ all ingredient names (raw + sub‑recipes)
        const allNames = collectAllIngredientNames(recipeId);
        allNames.forEach(name => {
            if (!RESOURCE_PRICES[name]) {
                RESOURCE_PRICES[name] = {
                    stackSize: isGatherable(name) ? 100 : 1,
                    cost: 0
                };
            }
        });

        // 3️⃣ recompute derived sub‑recipe costs **before** UI rebuild
        currentRecipeId = recipeId;
        refreshDerivedRecipePrices();

        // 4️⃣ rebuild UI limited to this recipe’s names
        rebuildResourceTable(allNames);
    }

    // --------------------------------------------------------------
    // Row creator for the resource‑price editor (keeps map in sync)
    // --------------------------------------------------------------
    function createResourceRow(name = '', stack = 100, gold = 0) {
        const tr = document.createElement('tr');

        // Name
        const tdName = document.createElement('td');
        const nameInp = document.createElement('input');
        nameInp.type = 'text';
        nameInp.value = name;
        nameInp.required = true;
        tdName.appendChild(nameInp);
        tr.appendChild(tdName);

        // Stack size
        const tdStack = document.createElement('td');
        const stackInp = document.createElement('input');
        stackInp.type = 'number';
        stackInp.min = '1';
        stackInp.value = stack;
        tdStack.appendChild(stackInp);
        tr.appendChild(tdStack);

        // Gold per stack
        const tdGold = document.createElement('td');
        const goldInp = document.createElement('input');
        goldInp.type = 'number';
        goldInp.min = '0';
        goldInp.step = '0.01';
        goldInp.value = gold;
        tdGold.appendChild(goldInp);
        tr.appendChild(tdGold);

        // Remove button
        const tdRemove = document.createElement('td');
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.textContent = '✕';
        rmBtn.title = 'Remove this resource';
        rmBtn.addEventListener('click', () => {
            const enteredName = nameInp.value.trim();
            tr.remove();
            if (enteredName && RESOURCE_PRICES[enteredName]) {
                delete RESOURCE_PRICES[enteredName];
                persistResourcePrices();
                refreshDerivedRecipePrices();
                syncIngredientUnitCosts();
                updateAll();
            }
        });
        tdRemove.appendChild(rmBtn);
        tr.appendChild(tdRemove);

        // Keep the map in sync when any field changes
        let changeTimer;
        const onChange = () => {
            clearTimeout(changeTimer);
            changeTimer = setTimeout(() => {
                const enteredName = nameInp.value.trim();
                if (!enteredName) return;

                const stackRaw = stackInp.value.trim();
                const goldRaw = goldInp.value.trim();

                const stackVal = stackRaw
                    ? parseInt(stackRaw, 10)
                    : (isGatherable(enteredName) ? 100 : 1);
                const goldVal = goldRaw ? parseFloat(goldRaw) : 0;

                RESOURCE_PRICES[enteredName] = { stackSize: stackVal, cost: goldVal };
                persistResourcePrices();
                refreshDerivedRecipePrices();
                syncIngredientUnitCosts();
                updateAll();
            }, 250);
        };
        nameInp.addEventListener('input', onChange);
        stackInp.addEventListener('input', onChange);
        goldInp.addEventListener('input', onChange);

        return tr;
    }

    // --------------------------------------------------------------
    // Load static JSON files (fallback if KV is empty)
    // --------------------------------------------------------------
    async function loadStaticRecipes() {
        try {
            const resp = await fetch('recipes.json');
            if (!resp.ok) throw new Error('could not fetch');
            const data = await resp.json();
            ALL_RECIPES = data;
            console.log('📦 recipes.json loaded (static fallback)');
            populateCategorySelect();
        } catch (e) {
            console.error('❌ Could not load static recipes.json', e);
        }
    }

    async function loadStaticResources() {
        try {
            const resp = await fetch('resource-prices.json');
            if (!resp.ok) throw new Error('no file');
            const data = await resp.json();
            Object.assign(RESOURCE_PRICES, data);
            console.log('💰 resource‑prices.json loaded (static fallback)');
        } catch (e) {
            console.log('ℹ️ No static resource‑prices.json – starting empty');
        }
    }

    // --------------------------------------------------------------
    // Populate category / recipe dropdowns
    // --------------------------------------------------------------
    function populateCategorySelect() {
        const placeholder = '<option value="">— Select category —</option>';
        const opts = Object.keys(ALL_RECIPES)
            .sort()
            .map(cat => `<option value="${cat}">${capitalize(cat)}</option>`)
            .join('');
        categorySelect.innerHTML = placeholder + opts;
    }

    function populateRecipeSelect() {
        const cat = categorySelect.value;
        const placeholder = '<option value="">— Select a recipe —</option>';
        if (!cat) { recipeSelect.innerHTML = placeholder; return; }

        const recipesInCat = ALL_RECIPES[cat] || [];

        // reset flat map
        Object.keys(RECIPES).forEach(k => delete RECIPES[k]);
        recipesInCat.forEach(r => {
            const id = r.id || slugify(r.name);
            RECIPES[id] = {
                name: r.name,
                ingredients: (r.ingredients || []).slice(0, 8),
                produces: Number(r.produces) || 1,
                notes: r.notes || '',
                category: cat
            };
        });

        const opts = Object.entries(RECIPES)
            .sort(([, a], [, b]) => a.name.localeCompare(b.name))
            .map(([id, rec]) => `<option value="${id}">${rec.name}</option>`)
            .join('');
        recipeSelect.innerHTML = placeholder + opts;
    }

    // --------------------------------------------------------------
    // Load a recipe into the ingredient table (price table first!)
    // --------------------------------------------------------------
    function loadRecipe(recipeId, amount = 1) {
        const rows = Array.from(document.querySelectorAll('tbody .row'));

        // clear rows
        rows.forEach(r => {
            r.querySelector('.name').value = '';
            r.querySelector('.unit-cost').value = '';
            r.querySelector('.qty').value = '';
            r.querySelector('.item-total').textContent = '0.00';
        });

        const rec = RECIPES[recipeId];
        if (!rec) { updateAll(); return; }

        // Build price table with derived sub‑recipe costs first
        syncResourceTableToRecipe(recipeId);

        // Fill ingredient rows – unit‑cost now already contains derived values
        const multiplier = Number(amount) / rec.produces;
        rec.ingredients.slice(0, 8).forEach((ing, i) => {
            const row = rows[i];
            const name = ing.name?.trim() ?? '';
            row.querySelector('.name').value = name;

            if (name && RESOURCE_PRICES[name]) {
                const unit = goldPerItem(name);
                row.querySelector('.unit-cost').value = unit.toFixed(4);
            }

            const baseQty = Number(ing.qty) || 0;
            row.querySelector('.qty').value = (baseQty * multiplier).toFixed(2);
        });

        updateAll();
    }

    // --------------------------------------------------------------
    // Re‑calculate totals
    // --------------------------------------------------------------
    function updateAll() {
        const rows = Array.from(document.querySelectorAll('tbody .row'));

        let rawGrandSum = 0;
        let totalItems = 0;

        rows.forEach(r => {
            const unitCost = parseNum(r.querySelector('.unit-cost').value);
            const qty = parseNum(r.querySelector('.qty').value);
            const subtotal = unitCost * qty;
            r.querySelector('.item-total').textContent = subtotal.toFixed(2);
            rawGrandSum += subtotal;
            totalItems += qty;
        });

        const displayGrand = rawGrandSum;
        grandTotalEl.textContent = displayGrand.toFixed(2);

        const roundedForFee = Math.ceil(displayGrand);
        const listingFee = Math.ceil(roundedForFee / 20);
        const feeEl = document.getElementById('listing-fee');
        if (feeEl) feeEl.textContent = listingFee.toFixed(2);

        totalItemsEl.textContent = totalItems;
        const selectedId = recipeSelect.value;
        const amountWanted = Number(recipeCountInput.value) || 1;
        const recursiveGold = selectedId ? computeRecipeCost(selectedId, amountWanted) : 0;
        totalGoldEl.textContent = recursiveGold.toFixed(2);
    }

    // --------------------------------------------------------------
    // Sync unit‑cost column when any resource price changes
    // --------------------------------------------------------------
    function syncIngredientUnitCosts() {
        const rows = Array.from(document.querySelectorAll('tbody .row'));
        rows.forEach(r => {
            const name = r.querySelector('.name').value.trim();
            if (!name) return;
            if (RESOURCE_PRICES[name]) {
                const unit = goldPerItem(name);
                r.querySelector('.unit-cost').value = unit.toFixed(4);
            } else {
                r.querySelector('.unit-cost').value = '';
            }
        });
    }

    // --------------------------------------------------------------
    //  SAVE HELPERS – POST to Vercel serverless endpoints
    // --------------------------------------------------------------
    async function saveRecipesToServer() {
        try {
            const resp = await fetch('/api/save-recipes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(ALL_RECIPES)
            });
            const json = await resp.json();
            if (json.success) console.log('✅ recipes saved via KV');
            else console.error('❌ Server rejected recipes', json);
        } catch (e) {
            console.error('❌ Failed to POST recipes', e);
        }
    }

    async function saveResourcesToServer() {
        try {
            const resp = await fetch('/api/save-resources', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(RESOURCE_PRICES)
            });
            const json = await resp.json();
            if (json.success) console.log('✅ resources saved via KV');
            else console.error('❌ Server rejected resources', json);
        } catch (e) {
            console.error('❌ Failed to POST resources', e);
        }
    }

    // --------------------------------------------------------------
    // Add “Save” buttons under the resource table
    // --------------------------------------------------------------
    const afterElement = document.querySelector('.resource-controls') || document.body;
    const saveDiv = document.createElement('div');
    saveDiv.style.marginTop = '0.5rem';
    saveDiv.innerHTML = `
        <button type="button" id="save-recipes">Save recipes</button>
        <button type="button" id="save-resources" style="margin-left:0.5rem;">
            Save resources
        </button>`;
    afterElement.appendChild(saveDiv);
    document.getElementById('save-recipes')
        .addEventListener('click', saveRecipesToServer);
    document.getElementById('save-resources')
        .addEventListener('click', saveResourcesToServer);

    // --------------------------------------------------------------
    // UI wiring for selectors
    // --------------------------------------------------------------
    categorySelect.addEventListener('change', () => {
        recipeSelect.value = '';
        populateRecipeSelect();
    });

    recipeSelect.addEventListener('change', e => {
        const amt = Number(recipeCountInput.value) || 1;
        loadRecipe(e.target.value, amt);
    });

    recipeCountInput.addEventListener('input', e => {
        const key = recipeSelect.value;
        const amt = Number(e.target.value) || 1;
        loadRecipe(key, amt);
    });

    // live‑total listeners
    unitInputs.forEach(i => i.addEventListener('input', updateAll));
    qtyInputs.forEach(i => i.addEventListener('input', updateAll));

    // Reset button – clears ingredient rows but keeps prices
    resetBtn.addEventListener('click', e => {
        e.preventDefault();
        document.querySelectorAll('.name').forEach(inp => inp.value = '');
        document.querySelectorAll('.unit-cost').forEach(inp => inp.value = '');
        document.querySelectorAll('.qty').forEach(inp => inp.value = '');
        document.querySelectorAll('.item-total').forEach(el => el.textContent = '0.00');
        grandTotalEl.textContent = '0.00';
        totalItemsEl.textContent = '0';
        totalGoldEl.textContent = '0.00';
        recipeSelect.value = '';
        recipeCountInput.value = '1';
        resourceTableBody.innerHTML = '';
        resourceTableBody.appendChild(createResourceRow());
    });

    // --------------------------------------------------------------
    // ADD‑NEW‑RECIPE FORM (saves locally and to server)
    // --------------------------------------------------------------
    function createIngredientEntry() {
        const div = document.createElement('div');
        div.className = 'ingredient-entry';
        div.innerHTML = `
            <input type="text" class="ingredient-name" placeholder="Ingredient name" required>
            <input type="number" class="ingredient-qty" placeholder="Quantity" min="1" required>
            <button type="button" class="remove-ingredient" title="Remove ingredient">×</button>
        `;
        return div;
    }

    function clearRecipeForm() {
        newRecipeForm.reset();
        ingredientsList.innerHTML = '';
        ingredientsList.appendChild(createIngredientEntry());
    }

    addIngredientBtn.addEventListener('click', () => {
        if (ingredientsList.children.length < 8) {
            ingredientsList.appendChild(createIngredientEntry());
        } else {
            console.warn('Maximum of 8 ingredients allowed');
        }
    });

    ingredientsList.addEventListener('click', e => {
        if (e.target.classList.contains('remove-ingredient')) {
            if (ingredientsList.children.length > 1) {
                e.target.closest('.ingredient-entry').remove();
            } else {
                console.warn('A recipe must have at least one ingredient');
            }
        }
    });

    cancelRecipeBtn.addEventListener('click', clearRecipeForm);

    newRecipeForm.addEventListener('submit', async e => {
        e.preventDefault();

        const recipeName = document.getElementById('recipe-name').value.trim();
        const category = document.getElementById('recipe-category').value;
        const produces = parseInt(document.getElementById('recipe-produces').value, 10) || 1;

        const ingredients = [];
        document.querySelectorAll('.ingredient-entry').forEach(entry => {
            const name = entry.querySelector('.ingredient-name').value.trim();
            const qty = parseInt(entry.querySelector('.ingredient-qty').value, 10);
            if (name && qty > 0) ingredients.push({ name, qty });
        });

        if (!recipeName || !category || ingredients.length === 0) {
            console.warn('Please fill in all required fields.');
            return;
        }

        const id = slugify(recipeName);
        const newRec = { id, name: recipeName, produces, ingredients };

        if (!ALL_RECIPES[category]) ALL_RECIPES[category] = [];

        const existingIdx = ALL_RECIPES[category].findIndex(r => r.id === id);
        if (existingIdx >= 0) {
            ALL_RECIPES[category][existingIdx] = newRec;
        } else {
            ALL_RECIPES[category].push(newRec);
        }

        // Alphabetical order for nicer UI
        ALL_RECIPES[category].sort((a, b) => a.name.localeCompare(b.name));

        // Persist locally
        persistAllRecipes();

        // Also send to KV (fire‑and‑forget)
        await saveRecipesToServer();

        console.log(`Recipe “${recipeName}” added/updated in ${category}.`);
        clearRecipeForm();

        // Refresh UI if we are currently viewing that category
        if (categorySelect.value === category) {
            populateRecipeSelect();
        }
    });

    // --------------------------------------------------------------
    // LOCAL STORAGE PERSISTENCE (fallback / quick reload)
    // --------------------------------------------------------------
    function persistResourcePrices() {
        try {
            localStorage.setItem('resource_prices', JSON.stringify(RESOURCE_PRICES));
        } catch (e) {
            console.warn('⚠️ Could not persist resource prices', e);
        }
    }

    function persistAllRecipes() {
        try {
            localStorage.setItem('recipes_json', JSON.stringify(ALL_RECIPES));
            console.log('🗄️ recipes persisted to localStorage');
        } catch (e) {
            console.warn('⚠️ Could not persist recipes', e);
        }
    }

    function restoreResourcePricesFromStorage() {
        try {
            const saved = localStorage.getItem('resource_prices');
            if (saved) Object.assign(RESOURCE_PRICES, JSON.parse(saved));
        } catch (e) {
            console.warn('⚠️ Could not read stored resource prices', e);
        }
    }

    function restoreRecipesFromStorage() {
        try {
            const saved = localStorage.getItem('recipes_json');
            if (saved) {
                ALL_RECIPES = JSON.parse(saved);
                console.log('🗄️ Loaded persisted recipes from localStorage');
                populateCategorySelect();
            }
        } catch (e) {
            console.warn('⚠️ Could not read stored recipes', e);
        }
    }

    // --------------------------------------------------------------
    // LOAD FROM KV ON STARTUP (if data exists) – otherwise static fallback
    // --------------------------------------------------------------
    async function loadFromKV() {
        try {
            const resp = await fetch('/api/load-all');
            const data = await resp.json();

            if (data.recipes && Object.keys(data.recipes).length) {
                ALL_RECIPES = data.recipes;
                console.log('🔑 Loaded recipes from Vercel KV');
                populateCategorySelect();
            } else {
                console.log('🔑 No recipes in KV – using static files');
                await loadStaticRecipes();
            }

            if (data.resources && Object.keys(data.resources).length) {
                Object.assign(RESOURCE_PRICES, data.resources);
                console.log('🔑 Loaded resources from Vercel KV');
            } else {
                console.log('🔑 No resources in KV – using static files');
                await loadStaticResources();
            }
        } catch (e) {
            console.error('❌ Failed to load from KV – falling back to static', e);
            await loadStaticRecipes();
            await loadStaticResources();
        }
    }

    // --------------------------------------------------------------
    // INITIALISE EVERYTHING
    // --------------------------------------------------------------
    loadFromKV();                     // attempt KV first
    restoreRecipesFromStorage();      // localStorage fallback (quick reload)
    restoreResourcePricesFromStorage();
    updateAll();

    // Show an empty resource table until a recipe is selected.
    resourceTableBody.innerHTML = '';
    resourceTableBody.appendChild(createResourceRow());
});
