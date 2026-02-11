// index.js

let recipes = {};
let selectedRecipe = null;
let rawResources = {}; // raw resources keyed by name

// DOM elements
const categorySelect = document.getElementById("category-select");
const recipeSelect = document.getElementById("recipe-select");
const recipeCountInput = document.getElementById("recipe-count");
const unitsCreatedInput = document.getElementById("units-created");
const resourceTableBody = document.querySelector("#resource-table tbody");
const calcTableBody = document.querySelector(".calc-table tbody");
const grandTotalEl = document.getElementById("grand-total");
const listingFeeEl = document.getElementById("listing-fee");
const totalItemsEl = document.getElementById("total-items");
const totalGoldEl = document.getElementById("total-gold");
const addResourceBtn = document.getElementById("add-resource");
const resetBtn = document.getElementById("reset");

let categoryTS = null;
let recipeTS = null;

// =====================
// Initialize Tom Select for search dropdowns
// =====================
function initTomSelect() {
    if (!categoryTS) {
        categoryTS = new TomSelect("#category-select", {
            create: false,
            sortField: { field: "text", direction: "asc" },
            placeholder: "Search or select a category..."
        });
    }
    if (!recipeTS) {
        recipeTS = new TomSelect("#recipe-select", {
            create: false,
            sortField: { field: "text", direction: "asc" },
            placeholder: "Search or select a recipe..."
        });
    }
}

// =====================
// Load recipes JSON
// =====================
async function loadRecipes() {
    try {
        const res = await fetch("recipes.json");
        recipes = await res.json();
        populateCategorySelect();
        initIngredientTable();
        initTomSelect();
    } catch (err) {
        console.error("Failed to load recipes.json:", err);
    }
}

// =====================
// Populate Category Dropdown
// =====================
function populateCategorySelect() {
    categorySelect.innerHTML = `<option value="">— Select a category —</option>`;
    Object.keys(recipes).forEach(cat => {
        const option = document.createElement("option");
        option.value = cat;
        option.textContent = cat;
        categorySelect.appendChild(option);
    });
    if (categoryTS) categoryTS.refreshOptions(false);
}

// =====================
// Populate Recipe Dropdown
// =====================
function populateRecipeSelect() {
    recipeSelect.innerHTML = `<option value="">— Select a recipe —</option>`;
    const cat = categorySelect.value;
    if (!cat || !recipes[cat]) return;
    recipes[cat].forEach(recipe => {
        const option = document.createElement("option");
        option.value = recipe.name;
        option.textContent = recipe.name;
        recipeSelect.appendChild(option);
    });
    if (recipeTS) recipeTS.refreshOptions(false);
}

// =====================
// Initialize Ingredient Table (8 rows)
// =====================
function initIngredientTable() {
    calcTableBody.innerHTML = "";
    for (let i = 0; i < 8; i++) {
        const tr = document.createElement("tr");
        tr.classList.add("row");
        tr.innerHTML = `
            <td><input class="name" type="text" placeholder="Ingredient name"></td>
            <td><input class="unit-cost" type="number" min="0" step="0.01" placeholder="0.00"></td>
            <td><input class="qty" type="number" min="0" step="1" placeholder="0"></td>
            <td class="item-total">0.00</td>
        `;
        calcTableBody.appendChild(tr);
    }
}

// =====================
// Find recipe by name
// =====================
function findRecipeByName(name) {
    for (const cat in recipes) {
        const rec = recipes[cat].find(r => r.name === name);
        if (rec) return rec;
    }
    return null;
}

// =====================
// Extract base resources recursively
// =====================
function extractBaseResources(recipe, multiplier = 1) {
    for (const [name, qty] of Object.entries(recipe.ingredients)) {
        if (!name || qty == null) continue;

        const subRecipe = findRecipeByName(name);
        if (subRecipe) {
            extractBaseResources(subRecipe, multiplier * qty / (subRecipe.produces || 1));
        } else {
            if (!rawResources[name]) rawResources[name] = { stackSize: 1, cost: 0 };
            rawResources[name].totalQty = (rawResources[name].totalQty || 0) + qty * multiplier;
        }
    }
}

// =====================
// Recursive ingredient cost
// =====================
function getIngredientCost(name, qty) {
    if (!name || qty <= 0) return 0;

    if (rawResources[name]) {
        const { stackSize, cost } = rawResources[name];
        const unitCost = cost / stackSize;
        return unitCost * qty;
    }

    const subRecipe = findRecipeByName(name);
    if (subRecipe) {
        const unitsMade = subRecipe.produces || 1;
        let totalCost = 0;
        for (const [ing, count] of Object.entries(subRecipe.ingredients)) {
            totalCost += getIngredientCost(ing, count);
        }
        return (totalCost / unitsMade) * qty;
    }

    return 0;
}

// =====================
// Populate Ingredient Table
// =====================
function populateIngredientTable(recipe, count = 1) {
    const rows = calcTableBody.querySelectorAll(".row");
    const ingredients = Object.entries(recipe.ingredients);

    rows.forEach((row, i) => {
        const nameInput = row.querySelector(".name");
        const qtyInput = row.querySelector(".qty");
        const unitCostInput = row.querySelector(".unit-cost");
        const itemTotalEl = row.querySelector(".item-total");

        if (i < ingredients.length) {
            const [name, qty] = ingredients[i];
            const adjustedQty = qty * count;
            const totalCost = getIngredientCost(name, adjustedQty);
            const costPerUnit = totalCost / adjustedQty;

            nameInput.value = name;
            qtyInput.value = adjustedQty;
            unitCostInput.value = costPerUnit.toFixed(2);
            itemTotalEl.textContent = (costPerUnit * adjustedQty).toFixed(2);
        } else {
            nameInput.value = "";
            qtyInput.value = "";
            unitCostInput.value = "";
            itemTotalEl.textContent = "0.00";
        }
    });

    updateTotals();
}

// =====================
// Render Resource Table
// =====================
function renderResourceTable() {
    const oldResources = {};
    resourceTableBody.querySelectorAll("tr").forEach(tr => {
        const name = tr.querySelector(".res-name").value.trim();
        if (name) oldResources[name] = {
            stackSize: parseFloat(tr.querySelector(".res-stack").value) || 1,
            cost: parseFloat(tr.querySelector(".res-cost").value) || 0
        };
    });

    resourceTableBody.innerHTML = "";

    Object.keys(rawResources).forEach(name => {
        if (!rawResources[name]) rawResources[name] = { stackSize: 1, cost: 0 };
        const stackSize = oldResources[name]?.stackSize ?? rawResources[name].stackSize;
        const cost = oldResources[name]?.cost ?? rawResources[name].cost;
        addResourceRow(name, stackSize, cost);
    });
}

// =====================
// Add Resource Row
// =====================
function addResourceRow(name = "", stackSize = 1, cost = 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
        <td><input type="text" class="res-name" value="${name}" placeholder="Resource"></td>
        <td><input type="number" min="1" class="res-stack" value="${stackSize}"></td>
        <td><input type="number" min="0" step="0.01" class="res-cost" value="${cost}"></td>
        <td><button type="button" class="remove-res">×</button></td>
    `;
    resourceTableBody.appendChild(tr);

    tr.querySelector(".remove-res").addEventListener("click", () => {
        tr.remove();
        updateRawResources();
        if (selectedRecipe) populateIngredientTable(selectedRecipe, parseInt(recipeCountInput.value));
    });

    tr.querySelectorAll("input").forEach(input => {
        input.addEventListener("input", () => {
            updateRawResources();
            if (selectedRecipe) populateIngredientTable(selectedRecipe, parseInt(recipeCountInput.value));
        });
    });

    updateRawResources();
}

// =====================
// Update Raw Resources
// =====================
function updateRawResources() {
    rawResources = {};
    resourceTableBody.querySelectorAll("tr").forEach(tr => {
        const name = tr.querySelector(".res-name").value.trim();
        const stack = parseFloat(tr.querySelector(".res-stack").value) || 1;
        const cost = parseFloat(tr.querySelector(".res-cost").value) || 0;
        if (name) rawResources[name] = { stackSize: stack, cost };
    });
}

// =====================
// Update Totals
// =====================
function updateTotals() {
    let total = 0;
    let totalItems = 0;
    const rows = calcTableBody.querySelectorAll(".row");

    rows.forEach(row => {
        const qty = parseFloat(row.querySelector(".qty").value) || 0;
        const unitCost = parseFloat(row.querySelector(".unit-cost").value) || 0;
        const itemTotal = qty * unitCost;
        row.querySelector(".item-total").textContent = itemTotal.toFixed(2);
        total += itemTotal;
        totalItems += qty;
    });

    const unitsCreated = parseFloat(unitsCreatedInput.value) || 1;

    grandTotalEl.textContent = total.toFixed(2);
    listingFeeEl.textContent = Math.ceil(total / 20).toFixed(2);
    totalItemsEl.textContent = totalItems;
    totalGoldEl.textContent = (total / unitsCreated).toFixed(2);
}

// =====================
// Event Listeners
// =====================
categorySelect.addEventListener("change", () => {
    populateRecipeSelect();
    recipeSelect.value = "";
});

recipeSelect.addEventListener("change", () => {
    const cat = categorySelect.value;
    const name = recipeSelect.value;
    selectedRecipe = recipes[cat]?.find(r => r.name === name);
    if (!selectedRecipe) return;

    unitsCreatedInput.value = selectedRecipe.produces || 1;

    rawResources = {};
    extractBaseResources(selectedRecipe);

    renderResourceTable();
    populateIngredientTable(selectedRecipe, parseInt(recipeCountInput.value) || 1);
});

recipeCountInput.addEventListener("input", () => {
    if (selectedRecipe) populateIngredientTable(selectedRecipe, parseInt(recipeCountInput.value) || 1);
});

unitsCreatedInput.addEventListener("input", () => {
    updateTotals();
});

addResourceBtn.addEventListener("click", () => addResourceRow());

resetBtn.addEventListener("click", () => {
    recipeSelect.value = "";
    categorySelect.value = "";
    recipeCountInput.value = 1;
    unitsCreatedInput.value = 1;
    resourceTableBody.innerHTML = "";
    initIngredientTable();
    grandTotalEl.textContent = "0.00";
    listingFeeEl.textContent = "0.00";
    totalItemsEl.textContent = "0";
    totalGoldEl.textContent = "0.00";
    rawResources = {};
});

// =====================
// Initialize
// =====================
loadRecipes();
