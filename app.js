const APP_PIN = "0408";

        function checkPin() {
            const savedAuth = localStorage.getItem('app_authenticated');
            if (savedAuth === 'true') {
                document.getElementById('pin-modal').classList.add('hidden');
            } else {
                document.getElementById('pin-modal').classList.remove('hidden');
                setTimeout(() => document.getElementById('pin-input').focus(), 100);
            }
        }

        function verifyPin() {
            const input = document.getElementById('pin-input').value;
            const errorEl = document.getElementById('pin-error');

            if (input === APP_PIN) {
                localStorage.setItem('app_authenticated', 'true');
                document.getElementById('pin-modal').classList.add('hidden');
                errorEl.classList.add('hidden');
            } else {
                errorEl.classList.remove('hidden');
                document.getElementById('pin-input').value = '';
                document.getElementById('pin-input').focus();
            }
        }

        window.addEventListener('DOMContentLoaded', checkPin);

        const SUPABASE_URL = "https://rsoiigloqrnxxfjnaxwz.supabase.co";
        const SUPABASE_KEY = "sb_publishable_hwRaYHIp6HAYIUO9HKawSQ_k7eV0pUq";
        const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        document.getElementById('date-pulled').valueAsDate = new Date();

        let activeSlotsData = [];
        let currentEditPullId = null;
        let pendingEditSelection = null;
        let cachedAllPulls = [];
        let cachedAnalyticsCarCounts = [];

        // Pack Search state
        let filteredMatchedPulls = [];
        let filteredMatchedPackGroups = [];
        let filteredViewMode = 'packs';
        let filteredCurrentPage = 1;
        let filteredPageSize = 25;

        let currentCalendarYear = new Date().getFullYear();
        let currentCalendarMonth = new Date().getMonth();
        let calendarViewMode = 'month';

        const todayObj = new Date();
        const todayStr = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}-${String(todayObj.getDate()).padStart(2, '0')}`;
        let selectedCalendarDate = todayStr;

        
        
        

        

        

        function escapeJsInAttr(val) {
            return String(val || '')
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/"/g, '&quot;');
        }

        function escapeHtmlText(val) {
            return String(val || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        let lastAction = null;
        const slotSuggestionState = {};
        const slotSearchRequestSequence = {};
        let editCarSuggestionState = { cars: [], selectedIndex: -1 };
        let editCarSearchRequestSequence = 0;
        let currentEditPackGroupId = null;
        let currentEditPackUsesGroupId = false;
        let currentEditPackRows = [];

        function normalizeCarName(name) {
            return String(name || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
        }

        async function fetchCarPullCounts(cars) {
            const carList = Array.isArray(cars) ? cars : [];
            const ids = Array.from(new Set(carList.map(car => car && car.id !== null && car.id !== undefined ? String(car.id) : '').filter(Boolean)));
            const names = Array.from(new Set(carList.map(car => car && car.name ? String(car.name) : '').filter(Boolean)));
            const byId = {};
            const byName = {};

            async function collectRows(buildQuery, callback) {
                let page = 0;
                const pageSize = 1000;
                while (page < 1000) {
                    const start = page * pageSize;
                    const end = start + pageSize - 1;
                    const result = await buildQuery().range(start, end);
                    if (result.error) throw result.error;
                    const rows = result.data || [];
                    rows.forEach(callback);
                    if (rows.length < pageSize) break;
                    page++;
                }
            }

            if (ids.length > 0) {
                await collectRows(
                    () => db.from('pulls').select('car_id, car_name')
                        .or('is_legacy.is.null,is_legacy.eq.false')
                        .in('car_id', ids),
                    row => {
                        if (row.car_id !== null && row.car_id !== undefined) {
                            const key = String(row.car_id);
                            byId[key] = (byId[key] || 0) + 1;
                        }
                    }
                );
            }

            if (names.length > 0) {
                await collectRows(
                    () => db.from('pulls').select('car_name')
                        .or('is_legacy.is.null,is_legacy.eq.false')
                        .is('car_id', null)
                        .in('car_name', names),
                    row => {
                        const key = normalizeCarName(row.car_name);
                        if (key) byName[key] = (byName[key] || 0) + 1;
                    }
                );
            }

            return { byId, byName };
        }

        function getCarPullCount(counts, car) {
            if (!counts || !car) return null;
            const byId = car.id !== null && car.id !== undefined ? (counts.byId[String(car.id)] || 0) : 0;
            const byName = counts.byName[normalizeCarName(car.name)] || 0;
            return byId + byName;
        }

        function setLastAction(actionType, dataPayload, description) {
            lastAction = { type: actionType, data: dataPayload };
            const btn = document.getElementById('global-undo-btn');
            const label = document.getElementById('undo-label');

            btn.disabled = false;
            btn.className = "bg-slate-800 hover:bg-slate-700 border border-emerald-600/60 text-emerald-400 font-medium text-xs px-3 py-1.5 rounded flex items-center space-x-1.5 cursor-pointer transition shadow-sm";
            label.textContent = `Undo: ${description}`;
        }

        function clearLastAction() {
            lastAction = null;
            const btn = document.getElementById('global-undo-btn');
            const label = document.getElementById('undo-label');

            btn.disabled = true;
            btn.className = "bg-slate-800 border border-slate-700 text-slate-500 font-medium text-xs px-3 py-1.5 rounded flex items-center space-x-1.5 cursor-not-allowed transition";
            label.textContent = "Undo (Ready)";
        }

        async function triggerGlobalUndo() {
            if (!lastAction) return;

            if (lastAction.type === 'SUBMIT_PACK') {
                const idsToDelete = lastAction.data.map(row => row.id);
                const { error } = await db.from('pulls').delete().in('id', idsToDelete);

                if (error) {
                    alert('Error undoing pack submission: ' + error.message);
                } else {
                    cachedAllPulls = [];
                    loadPulls();
                    if (!document.getElementById('tab-content-filtered').classList.contains('hidden')) {
                        await fetchAllDatabasePulls();
                        loadFilteredStats();
                    }
                    clearLastAction();
                }
            } else if (lastAction.type === 'DELETE_ROW' || lastAction.type === 'DELETE_PACK') {
                const { error } = await db.from('pulls').insert(lastAction.data);

                if (error) {
                    alert('Error undoing deletion: ' + error.message);
                } else {
                    cachedAllPulls = [];
                    loadPulls();
                    if (!document.getElementById('tab-content-filtered').classList.contains('hidden')) {
                        await fetchAllDatabasePulls();
                        loadFilteredStats();
                    }
                    clearLastAction();
                }
            }
        }

        // Collate Carbon Fibre -> Carbon Fiber in database and local cache
        async function collateCarbonFiberInDb() {
            const doneKey = 'carbon_fiber_collated_v1';
            if (localStorage.getItem(doneKey) === 'true') return;

            const { error } = await db
                .from('pulls')
                .update({ pack_type: 'Carbon Fiber' })
                .ilike('pack_type', 'carbon fibre');

            if (!error) {
                localStorage.setItem(doneKey, 'true');
                cachedAllPulls = [];
            } else {
                console.warn('Carbon Fiber collation notice:', error.message);
            }
        }

        // Archive legacy pulls into pulls_legacy and remove from active pulls
        async function archiveLegacyPulls() {
            const btn = document.getElementById('archive-legacy-btn');
            const { data: legacyRows, error: fetchErr } = await db
                .from('pulls')
                .select('*')
                .eq('is_legacy', true);

            if (fetchErr) {
                alert('Error checking legacy pulls: ' + fetchErr.message);
                return;
            }

            if (!legacyRows || legacyRows.length === 0) {
                alert('No active legacy pulls found to archive.');
                return;
            }

            if (!confirm(`Archive ${legacyRows.length} legacy pull rows into pulls_legacy and remove them from active pulls?`)) {
                return;
            }

            btn.disabled = true;
            btn.textContent = 'Archiving...';

            try {
                const { error: insertErr } = await db
                    .from('pulls_legacy')
                    .upsert(legacyRows, { onConflict: 'id' });

                if (insertErr) {
                    alert('Could not write to pulls_legacy table: ' + insertErr.message + '\n\nEnsure a pulls_legacy table exists in Supabase with the same columns as pulls.');
                    return;
                }

                const ids = legacyRows.map(r => r.id);
                const { error: deleteErr } = await db
                    .from('pulls')
                    .delete()
                    .in('id', ids);

                if (deleteErr) {
                    alert('Archived to pulls_legacy, but failed to remove from pulls: ' + deleteErr.message);
                    return;
                }

                cachedAllPulls = [];
                loadPulls();
                if (!document.getElementById('tab-content-analytics').classList.contains('hidden')) loadAnalyticsData();
                if (!document.getElementById('tab-content-calendar').classList.contains('hidden')) loadCalendarData();
                if (!document.getElementById('tab-content-filtered').classList.contains('hidden')) loadFilteredStatsSetup();

                alert(`Archived ${legacyRows.length} legacy rows to pulls_legacy.`);
            } finally {
                btn.disabled = false;
                btn.textContent = 'Archive Legacy';
            }
        }

        class CustomDropdown {
            constructor({ inputId, dropdownId, storageKey, defaultOptions, nextFocusId }) {
                this.input = document.getElementById(inputId);
                this.dropdown = document.getElementById(dropdownId);
                this.storageKey = storageKey;
                this.defaultOptions = defaultOptions || [];
                this.nextFocusId = nextFocusId || null;
                this.options = this.loadOptions();
                this.highlightedIndex = -1;
                this.init();
            }

            loadOptions() {
                let saved = null;
                try {
                    saved = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
                } catch (error) {
                    console.warn('Could not read saved dropdown options:', error);
                }
                let list = saved !== null && Array.isArray(saved) ? saved : this.defaultOptions.slice();
                list = list.map(opt => canonicalPackType(opt)).filter(Boolean);
                const sorted = this.sortOptions(Array.from(new Set(list)));
                localStorage.setItem(this.storageKey, JSON.stringify(sorted));
                return sorted;
            }

            saveOptions() {
                localStorage.setItem(this.storageKey, JSON.stringify(this.options));
            }

            sortOptions(arr) {
                return arr.slice().sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
            }

            addOption(value) {
                const trimmed = canonicalPackType(value);
                if (!trimmed) return;
                if (!this.options.some(opt => opt.toLowerCase() === trimmed.toLowerCase())) {
                    this.options.push(trimmed);
                    this.options = this.sortOptions(this.options);
                    this.saveOptions();
                }
            }

            deleteOption(value, event) {
                if (event) event.stopPropagation();
                this.options = this.options.filter(opt => opt !== value);
                this.saveOptions();
                if (this.input.value === value) this.input.value = '';
                this.render();
            }

            focusNext() {
                if (!this.nextFocusId) return;
                const next = document.getElementById(this.nextFocusId);
                if (next && !next.disabled) next.focus();
            }

            close() {
                this.dropdown.classList.add('hidden');
                this.highlightedIndex = -1;
                this.updateHighlight();
            }

            selectValue(value, addNew) {
                if (addNew) {
                    value = canonicalPackType(value);
                    this.addOption(value);
                }
                this.input.value = value;
                this.close();
                this.focusNext();
            }

            updateHighlight() {
                if (!this.dropdown) return;
                const rows = Array.from(this.dropdown.querySelectorAll('[data-dropdown-index]'));
                rows.forEach((row, index) => {
                    const active = index === this.highlightedIndex;
                    row.classList.toggle('dropdown-option-highlight', active);
                    row.setAttribute('aria-selected', active ? 'true' : 'false');
                });
                if (this.highlightedIndex >= 0 && rows[this.highlightedIndex]) {
                    rows[this.highlightedIndex].scrollIntoView({ block: 'nearest' });
                }
            }

            moveHighlight(direction) {
                const rows = Array.from(this.dropdown.querySelectorAll('[data-dropdown-index]'));
                if (rows.length === 0) return;
                if (this.highlightedIndex < 0) {
                    this.highlightedIndex = direction > 0 ? 0 : rows.length - 1;
                } else {
                    this.highlightedIndex = (this.highlightedIndex + direction + rows.length) % rows.length;
                }
                this.updateHighlight();
            }

            selectHighlighted() {
                const rows = Array.from(this.dropdown.querySelectorAll('[data-dropdown-index]'));
                if (this.highlightedIndex < 0 || !rows[this.highlightedIndex]) {
                    const query = this.input.value.trim();
                    if (query) {
                        const exact = this.options.find(opt => opt.toLowerCase() === query.toLowerCase());
                        if (exact) {
                            this.selectValue(exact, false);
                            return true;
                        }
                        this.selectValue(query, true);
                        return true;
                    }
                    return false;
                }
                const row = rows[this.highlightedIndex];
                this.selectValue(row.dataset.value || '', row.dataset.addNew === 'true');
                return true;
            }

            render() {
                const query = this.input.value.trim().toLowerCase();
                const filtered = this.options.filter(opt => opt.toLowerCase().includes(query));
                this.dropdown.innerHTML = '';
                this.highlightedIndex = -1;
                let rowIndex = 0;

                const exactMatch = this.options.some(opt => opt.toLowerCase() === query);
                if (query && !exactMatch) {
                    const addRow = document.createElement('div');
                    addRow.className = 'dropdown-option-row dropdown-add-option p-2 text-xs font-semibold border-b border-slate-800';
                    addRow.textContent = '+ Add "' + this.input.value.trim() + '"';
                    addRow.dataset.dropdownIndex = String(rowIndex++);
                    addRow.dataset.value = this.input.value.trim();
                    addRow.dataset.addNew = 'true';
                    addRow.setAttribute('role', 'option');
                    addRow.onmousedown = event => {
                        event.preventDefault();
                        this.selectValue(this.input.value.trim(), true);
                    };
                    this.dropdown.appendChild(addRow);
                }

                filtered.forEach(value => {
                    const row = document.createElement('div');
                    row.className = 'dropdown-option-row p-2 text-xs flex justify-between items-center border-b border-slate-800/60 last:border-0 text-slate-100';
                    row.dataset.dropdownIndex = String(rowIndex++);
                    row.dataset.value = value;
                    row.dataset.addNew = 'false';
                    row.setAttribute('role', 'option');

                    const textSpan = document.createElement('span');
                    textSpan.textContent = value;
                    textSpan.className = 'flex-1';
                    row.appendChild(textSpan);

                    const deleteButton = document.createElement('button');
                    deleteButton.type = 'button';
                    deleteButton.className = 'text-slate-500 hover:text-red-400 font-bold px-1.5 py-0.5 rounded text-xs ml-2 hover:bg-slate-700/50 transition';
                    deleteButton.textContent = '✕';
                    deleteButton.title = 'Remove saved option';
                    deleteButton.onmousedown = event => {
                        event.preventDefault();
                        event.stopPropagation();
                        this.deleteOption(value, event);
                    };
                    row.appendChild(deleteButton);

                    row.onmousedown = event => {
                        if (event.target === deleteButton) return;
                        event.preventDefault();
                        this.selectValue(value, false);
                    };
                    this.dropdown.appendChild(row);
                });
            }

            open() {
                document.querySelectorAll('.custom-dropdown-list').forEach(element => element.classList.add('hidden'));
                this.options = this.loadOptions();
                this.render();
                this.dropdown.classList.remove('hidden');
            }

            handleKeydown(event) {
                if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    if (this.dropdown.classList.contains('hidden')) this.open();
                    this.moveHighlight(1);
                } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    if (this.dropdown.classList.contains('hidden')) this.open();
                    this.moveHighlight(-1);
                } else if (event.key === 'Enter') {
                    if (!this.dropdown.classList.contains('hidden')) {
                        event.preventDefault();
                        this.selectHighlighted();
                    }
                } else if (event.key === 'Escape') {
                    if (!this.dropdown.classList.contains('hidden')) {
                        event.preventDefault();
                        this.close();
                    }
                }
            }

            init() {
                if (!this.input || !this.dropdown) return;
                this.input.addEventListener('focus', () => this.open());
                this.input.addEventListener('input', () => {
                    this.options = this.loadOptions();
                    this.render();
                    this.dropdown.classList.remove('hidden');
                });
                this.input.addEventListener('keydown', event => this.handleKeydown(event));
                this.input.addEventListener('blur', () => {
                    window.setTimeout(() => this.close(), 180);
                });
            }
        }

        let packTypeDropdown, obtainedDropdown, flavourDropdown;
        let packEditTypeDropdown, packEditObtainedDropdown, packEditFlavourDropdown;

                function switchTab(tabName) {
            ['logger', 'analytics', 'calendar', 'filtered'].forEach(t => {
                const content = document.getElementById(`tab-content-${t}`);
                const btn = document.getElementById(`tab-btn-${t}`);
                if (t === tabName) {
                    content.classList.remove('hidden');
                    if (t === 'logger') {
                        btn.className = "px-5 py-2.5 text-sm font-bold rounded-t-lg bg-emerald-600 text-white border-b-2 border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer flex items-center gap-2";
                    } else {
                        btn.className = "px-4 py-2 text-sm font-medium rounded-t-lg bg-slate-800 text-emerald-400 border-b-2 border-emerald-500 cursor-pointer";
                    }
                } else {
                    content.classList.add('hidden');
                    if (t === 'logger') {
                        btn.className = "px-4 py-2 text-sm font-medium rounded-t-lg text-emerald-400/80 hover:text-emerald-300 cursor-pointer flex items-center gap-1.5 border border-emerald-600/30 bg-emerald-950/20";
                    } else {
                        btn.className = "px-4 py-2 text-sm font-medium rounded-t-lg text-slate-400 hover:text-slate-200 cursor-pointer";
                    }
                }
            });

            if (tabName === 'analytics') {
                loadAnalyticsData();
            } else if (tabName === 'calendar') {
                loadCalendarData();
            } else if (tabName === 'filtered') {
                loadFilteredStatsSetup();
            } else {
                loadPulls();
            }
        }

        function populateCardCountOptions() {
            const select = document.getElementById('card-count-select');
            select.innerHTML = '';
            for (let i = 1; i <= 100; i++) {
                const opt = document.createElement('option');
                opt.value = i;
                opt.textContent = `${i} ${i === 1 ? 'Card' : 'Cards'}`;
                if (i === 5) opt.selected = true;
                select.appendChild(opt);
            }
        }

        function getRarityClass(rarity) {
            const r = (rarity || '').toLowerCase();
            if (r.includes('legendary')) return { text: 'rarity-legendary', badge: 'badge-legendary', hex: '#fbbf24' };
            if (r.includes('epic')) return { text: 'rarity-epic', badge: 'badge-epic', hex: '#c084fc' };
            if (r.includes('ultra rare')) return { text: 'rarity-ultra-rare', badge: 'badge-ultra-rare', hex: '#f87171' };
            if (r.includes('super rare')) return { text: 'rarity-super-rare', badge: 'badge-super-rare', hex: '#fde047' };
            if (r.includes('rare')) return { text: 'rarity-rare', badge: 'badge-rare', hex: '#60a5fa' };
            if (r.includes('uncommon')) return { text: 'rarity-uncommon', badge: 'badge-uncommon', hex: '#4ade80' };
            if (r.includes('common')) return { text: 'rarity-common', badge: 'badge-common', hex: '#9ca3af' };
            return { text: 'text-slate-400', badge: 'bg-slate-800 text-slate-400', hex: '#94a3b8' };
        }

        function toggleFlavourField() {
            const regular = document.getElementById('regular-pack').value;
            const container = document.getElementById('flavour-container');
            const subtypeInput = document.getElementById('pack-subtype');

            if (regular === 'No') {
                container.classList.remove('hidden');
                if (subtypeInput.value === 'Regular') subtypeInput.value = '';
                subtypeInput.required = true;
            } else {
                container.classList.add('hidden');
                subtypeInput.value = 'Regular';
                subtypeInput.required = false;
            }
        }

        function generateCardSlots() {
            const count = parseInt(document.getElementById('card-count-select').value) || 5;
            const container = document.getElementById('slots-container');
            container.innerHTML = '';
            activeSlotsData = new Array(count).fill(null);

            for (let i = 0; i < count; i++) {
                const slotDiv = document.createElement('div');
                slotDiv.className = "relative bg-slate-900 border border-slate-700/80 p-2.5 rounded space-y-1";
                slotDiv.innerHTML = `
                    <div class="flex justify-between items-center text-[11px] text-slate-400">
                        <span class="font-mono font-semibold text-slate-300">Card ${i + 1}</span>
                        <span id="slot-badge-${i}" class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800">Pending</span>
                    </div>
                    <input type="text" id="slot-input-${i}" oninput="searchCarsForSlot(${i})" onkeydown="handleSlotSearchKeydown(event, ${i})" placeholder="Search car name..." autocomplete="off" class="w-full bg-slate-800 border border-slate-700 rounded p-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500">
                    <div id="slot-suggestions-${i}" class="absolute left-0 right-0 top-14 bg-slate-900 border border-slate-700 rounded shadow-2xl max-h-60 overflow-y-auto hidden z-30"></div>
                `;
                container.appendChild(slotDiv);
            }
        }

        async function searchCarsForSlot(slotIndex) {
            const query = document.getElementById('slot-input-' + slotIndex).value.trim();
            const suggestions = document.getElementById('slot-suggestions-' + slotIndex);
            slotSearchRequestSequence[slotIndex] = (slotSearchRequestSequence[slotIndex] || 0) + 1;
            const requestId = slotSearchRequestSequence[slotIndex];

            document.querySelectorAll('[id^="slot-suggestions-"]').forEach(element => {
                if (element.id !== 'slot-suggestions-' + slotIndex) element.classList.add('hidden');
            });

            if (query.length < 2) {
                suggestions.classList.add('hidden');
                slotSuggestionState[slotIndex] = { cars: [], selectedIndex: -1 };
                return;
            }

            const result = await db.from('cars')
                .select('id, name, rarity, rq')
                .ilike('name', '%' + query + '%')
                .order('rq', { ascending: false })
                .limit(300);

            if (requestId !== slotSearchRequestSequence[slotIndex]) return;
            if (result.error) {
                suggestions.innerHTML = '<div class="p-2 text-xs text-red-400">Car search failed: ' + escapeHtmlText(result.error.message) + '</div>';
                suggestions.classList.remove('hidden');
                return;
            }
            const data = result.data || [];
            if (data.length === 0) {
                slotSuggestionState[slotIndex] = { cars: [], selectedIndex: -1 };
                suggestions.innerHTML = '<div class="p-2 text-xs text-slate-500">No matching cars</div>';
                suggestions.classList.remove('hidden');
                return;
            }

            let counts = null;
            try {
                counts = await fetchCarPullCounts(data);
            } catch (error) {
                console.warn('Could not retrieve live duplicate counts:', error.message);
            }
            if (requestId !== slotSearchRequestSequence[slotIndex]) return;

            const selectedEarlierInPack = {};
            activeSlotsData.slice(0, slotIndex).filter(Boolean).forEach(car => {
                const key = String(car.id);
                selectedEarlierInPack[key] = (selectedEarlierInPack[key] || 0) + 1;
            });

            suggestions.innerHTML = data.map((car, index) => {
                const classes = getRarityClass(car.rarity);
                const baseCount = getCarPullCount(counts, car);
                const priorInPack = selectedEarlierInPack[String(car.id)] || 0;
                const priorCount = baseCount === null ? null : baseCount + priorInPack;
                const duplicateMarkup = priorCount === null
                    ? '<span class="text-[9px] text-slate-500 border border-slate-700 rounded px-1.5 py-0.5">CHECK</span>'
                    : priorCount === 0
                        ? '<span class="text-[9px] text-emerald-400 border border-emerald-700/60 rounded px-1.5 py-0.5">NEW</span>'
                        : '<span class="text-[9px] text-amber-300 border border-amber-700/60 rounded px-1.5 py-0.5">DUP ×' + priorCount + '</span>';
                return '<div data-car-index="' + index + '" class="dropdown-option-row p-2 cursor-pointer text-xs flex justify-between items-center gap-2 border-b border-slate-800 last:border-0">' +
                    '<span class="text-slate-100 font-medium min-w-0 truncate">' + escapeHtmlText(car.name) + '</span>' +
                    '<span class="flex items-center gap-2 shrink-0">' + duplicateMarkup +
                    '<span class="font-mono ' + classes.text + '">RQ ' + (car.rq || 0) + ' • ' + escapeHtmlText(car.rarity) + '</span></span></div>';
            }).join('');

            slotSuggestionState[slotIndex] = { cars: data, selectedIndex: 0 };
            suggestions.querySelectorAll('[data-car-index]').forEach(row => {
                const index = Number(row.dataset.carIndex);
                row.onmousedown = event => {
                    event.preventDefault();
                    const car = data[index];
                    selectCarForSlot(slotIndex, car.id, car.name, car.rarity, car.rq);
                };
            });
            updateSlotSuggestionHighlight(slotIndex, 0);
            suggestions.classList.remove('hidden');
        }

        function updateSlotSuggestionHighlight(slotIndex, selectedIndex) {
            const suggestions = document.getElementById('slot-suggestions-' + slotIndex);
            const state = slotSuggestionState[slotIndex];
            if (!suggestions || !state) return;
            state.selectedIndex = selectedIndex;
            const rows = Array.from(suggestions.querySelectorAll('[data-car-index]'));
            rows.forEach((row, index) => {
                row.classList.toggle('dropdown-option-highlight', index === selectedIndex);
                row.setAttribute('aria-selected', index === selectedIndex ? 'true' : 'false');
            });
            if (rows[selectedIndex]) rows[selectedIndex].scrollIntoView({ block: 'nearest' });
        }

        function handleSlotSearchKeydown(event, slotIndex) {
            const suggestions = document.getElementById('slot-suggestions-' + slotIndex);
            const state = slotSuggestionState[slotIndex];
            if (event.key === 'Escape') {
                if (suggestions && !suggestions.classList.contains('hidden')) {
                    event.preventDefault();
                    suggestions.classList.add('hidden');
                }
                return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
            if (!suggestions || suggestions.classList.contains('hidden') || !state || state.cars.length === 0) return;
            event.preventDefault();
            if (event.key === 'Enter') {
                const index = state.selectedIndex >= 0 ? state.selectedIndex : 0;
                const car = state.cars[index];
                if (car) selectCarForSlot(slotIndex, car.id, car.name, car.rarity, car.rq);
                return;
            }
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const next = state.selectedIndex < 0
                ? (direction > 0 ? 0 : state.cars.length - 1)
                : (state.selectedIndex + direction + state.cars.length) % state.cars.length;
            updateSlotSuggestionHighlight(slotIndex, next);
        }

                function selectCarForSlot(slotIndex, id, name, rarity, rq) {
            activeSlotsData[slotIndex] = { id, name, rarity, rq };
            document.getElementById('slot-input-' + slotIndex).value = name + ' (RQ ' + rq + ')';

            const badge = document.getElementById('slot-badge-' + slotIndex);
            const classes = getRarityClass(rarity);
            badge.textContent = rarity;
            badge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded font-semibold ' + classes.badge;

            document.getElementById('slot-suggestions-' + slotIndex).classList.add('hidden');
            slotSuggestionState[slotIndex] = { cars: [], selectedIndex: -1 };

            const nextInput = document.getElementById('slot-input-' + (slotIndex + 1));
            if (nextInput) nextInput.focus();
        }

                async function submitPack() {
            const date = document.getElementById('date-pulled').value;
            const packType = canonicalPackType(document.getElementById('pack-type').value);
            const obtained = document.getElementById('obtained').value.trim();
            const regularPack = document.getElementById('regular-pack').value;
            let packSubtype = document.getElementById('pack-subtype').value.trim();

            if (!date || !packType || !obtained) {
                alert('Please complete all required fields.');
                return;
            }

            document.getElementById('pack-type').value = packType;
            packTypeDropdown.addOption(packType);
            obtainedDropdown.addOption(obtained);

            if (regularPack === 'Yes') {
                packSubtype = 'Regular';
            } else {
                if (!packSubtype) {
                    alert('Please enter a collection flavour.');
                    return;
                }
                flavourDropdown.addOption(packSubtype);
            }

            const count = parseInt(document.getElementById('card-count-select').value, 10) || 5;
            for (let i = 0; i < count; i++) {
                if (!activeSlotsData[i]) {
                    alert('Please select a car for Card ' + (i + 1) + '.');
                    return;
                }
            }

            const packGroupId = crypto.randomUUID();
            const rowsToInsert = activeSlotsData.slice(0, count).map((car, index) => ({
                date: date,
                pack_type: packType,
                obtained: obtained,
                pack_subtype: packSubtype,
                car_name: car.name,
                car_rarity: car.rarity,
                car_rq: car.rq,
                car_id: car.id,
                pack_group_id: packGroupId,
                slot_number: index + 1,
                is_legacy: false
            }));

            const { data, error } = await db.from('pulls').insert(rowsToInsert).select();
            if (error) {
                alert('Error submitting pack: ' + error.message);
                return;
            }

            cachedAllPulls = [];
            setLastAction('SUBMIT_PACK', data, packType + ' Pack (' + count + ' Cards)');

            // Keep the date and card count, but clear the fields for the next opening.
            document.getElementById('pack-type').value = '';
            document.getElementById('obtained').value = '';
            document.getElementById('regular-pack').value = 'Yes';
            document.getElementById('pack-subtype').value = '';
            packTypeDropdown.close();
            obtainedDropdown.close();
            flavourDropdown.close();
            toggleFlavourField();
            generateCardSlots();
            document.getElementById('pack-type').focus();

            await loadPulls();
        }

                function formatDisplayDate(dateString) {
            if (!dateString) return '-';
            const parts = dateString.split('-');
            if (parts.length === 3) {
                const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
                const monthIdx = parseInt(parts[1], 10) - 1;
                return `${parseInt(parts[2], 10)}-${months[monthIdx]}-${parts[0]}`;
            }
            return dateString;
        }

        async function loadPulls() {
            const { data, error } = await db
                .from('pulls')
                .select('*')
                .or('is_legacy.is.null,is_legacy.eq.false')
                .order('created_at', { ascending: false })
                .order('slot_number', { ascending: true })
                .limit(30);

            const tbody = document.getElementById('pulls-table-body');
            if (error || !data || data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="9" class="p-4 text-center text-slate-500">' +
                    (error ? 'Error loading records: ' + escapeHtmlText(error.message) : 'No logged pulls found') + '</td></tr>';
                return;
            }

            const normalised = data.map(row => ({ ...row, pack_type: canonicalPackType(row.pack_type) }));
            try {
                const counts = await fetchCarPullCounts(normalised);
                normalised.forEach(row => {
                    const total = getCarPullCount(counts, row);
                    row.duplicateStatus = total === null ? '' : (total <= 1 ? 'NEW' : 'DUP ×' + total);
                });
            } catch (countError) {
                console.warn('Could not retrieve recent-pull duplicate counts:', countError.message);
            }
            tbody.innerHTML = renderTableRows(normalised);
        }

                async function fetchAllDatabaseCars() {
            let allCars = [];
            let pageSize = 1000;
            let page = 0;
            let fetchMore = true;

            while (fetchMore) {
                const start = page * pageSize;
                const end = start + pageSize - 1;
                const { data, error } = await db.from('cars').select('id, name, model_year, rq, rarity').range(start, end);

                if (error) {
                    console.warn('Error fetching cars table:', error.message);
                    break;
                }

                if (!data || data.length === 0) {
                    fetchMore = false;
                } else {
                    allCars = allCars.concat(data);
                    if (data.length < pageSize) {
                        fetchMore = false;
                    }
                }
                page++;
                if (page > 100) break;
            }
            return allCars;
        }

        async function fetchAllDatabasePulls(showErrors = true) {
            let allData = [];
            let pageSize = 1000;
            let page = 0;
            let fetchMore = true;

            while (fetchMore) {
                const start = page * pageSize;
                const end = start + pageSize - 1;
                const { data, error } = await db
                    .from('pulls')
                    .select('*')
                    .or('is_legacy.is.null,is_legacy.eq.false')
                    .range(start, end);

                if (error) {
                    if (showErrors) {
                        alert('Error loading data: ' + error.message);
                        break;
                    }
                    throw error;
                }

                if (!data || data.length === 0) {
                    fetchMore = false;
                } else {
                    allData = allData.concat(data.map(r => ({ ...r, pack_type: canonicalPackType(r.pack_type) })));
                    if (data.length < pageSize) {
                        fetchMore = false;
                    }
                }
                page++;
                if (page > 100) break;
            }
            cachedAllPulls = allData;
            return allData;
        }

        async function exportActivePulls(format) {
            const csvButton = document.getElementById('export-csv-btn');
            const jsonButton = document.getElementById('export-json-btn');
            const activeButton = format === 'csv' ? csvButton : jsonButton;
            const originalText = activeButton ? activeButton.textContent : '';
            if (activeButton) {
                activeButton.disabled = true;
                activeButton.textContent = 'Exporting...';
            }

            try {
                const rows = await fetchAllDatabasePulls(false);
                if (!rows.length) {
                    alert('There are no active pulls to export.');
                    return;
                }

                const now = new Date();
                const timestamp = now.getFullYear() + '-' +
                    String(now.getMonth() + 1).padStart(2, '0') + '-' +
                    String(now.getDate()).padStart(2, '0') + '_' +
                    String(now.getHours()).padStart(2, '0') +
                    String(now.getMinutes()).padStart(2, '0') +
                    String(now.getSeconds()).padStart(2, '0');

                let content;
                let mimeType;
                let extension;
                if (format === 'csv') {
                    const headers = Array.from(new Set(rows.flatMap(row => Object.keys(row))));
                    const escapeCsv = value => {
                        if (value === null || value === undefined) return '';
                        const textValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
                        return '"' + textValue.replace(/"/g, '""') + '"';
                    };
                    content = '\uFEFF' + [
                        headers.map(escapeCsv).join(','),
                        ...rows.map(row => headers.map(header => escapeCsv(row[header])).join(','))
                    ].join('\r\n');
                    mimeType = 'text/csv;charset=utf-8';
                    extension = 'csv';
                } else if (format === 'json') {
                    content = JSON.stringify(rows, null, 2);
                    mimeType = 'application/json;charset=utf-8';
                    extension = 'json';
                } else {
                    throw new Error('Unknown export format.');
                }

                const blob = new Blob([content], { type: mimeType });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = 'top-drives-pulls-' + timestamp + '.' + extension;
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (error) {
                alert('Export failed: ' + error.message);
            } finally {
                if (activeButton) {
                    activeButton.disabled = false;
                    activeButton.textContent = originalText;
                }
            }
        }

                // Compute expected counts for a set of pulls grouped by pack
        function computeExpectedCountsForPulls(pullsList) {
            const expectedCounts = { "Legendary": 0, "Epic": 0, "Ultra Rare": 0, "Super Rare": 0, "Rare": 0, "Uncommon": 0, "Common": 0 };
            const groups = {};
            pullsList.forEach(pull => {
                const gid = pull.pack_group_id || pull.id;
                if (!groups[gid]) groups[gid] = [];
                groups[gid].push(pull);
            });

            Object.values(groups).forEach(groupPulls => {
                const totalInBundle = groupPulls.length;
                const sample = groupPulls[0];
                const packType = canonicalPackType(sample.pack_type);
                const rawSubtype = sample.pack_subtype ? sample.pack_subtype.trim().toLowerCase() : '';
                const isRegular = (rawSubtype === 'regular' || rawSubtype === '');
                const subtypeKey = isRegular ? 'Regular' : 'Not regular';

                if (PACK_ODDS_DATA[packType]) {
                    const packVariant = PACK_ODDS_DATA[packType][subtypeKey] || PACK_ODDS_DATA[packType]['Regular'];
                    if (packVariant) {
                        const totalVariantSlots = Object.keys(packVariant).length || 5;
                        groupPulls.forEach(pull => {
                            const slotNum = pull.slot_number || 1;
                            let mappedSlot;
                            if (totalVariantSlots === 1) {
                                mappedSlot = 1;
                            } else {
                                mappedSlot = Math.floor(((slotNum - 1) * 5) / totalInBundle) + 1;
                                if (mappedSlot > 5) mappedSlot = 5;
                                if (mappedSlot < 1) mappedSlot = 1;
                            }
                            const slotData = packVariant[mappedSlot] || packVariant[String(mappedSlot)] || packVariant[1];
                            if (slotData) {
                                for (const [rarity, pct] of Object.entries(slotData)) {
                                    expectedCounts[rarity] = (expectedCounts[rarity] || 0) + (pct / 100);
                                }
                            }
                        });
                    }
                }
            });

            return expectedCounts;
        }

        function calcHighRarityLuck(pullsList) {
            let actualHigh = 0;
            pullsList.forEach(p => {
                if (["Legendary", "Epic", "Ultra Rare"].includes(p.car_rarity)) actualHigh++;
            });
            const exp = computeExpectedCountsForPulls(pullsList);
            const expectedHigh = (exp["Legendary"] || 0) + (exp["Epic"] || 0) + (exp["Ultra Rare"] || 0);
            if (expectedHigh <= 0) {
                return { pct: null, actualHigh, expectedHigh };
            }
            return {
                pct: (actualHigh / expectedHigh) * 100,
                actualHigh,
                expectedHigh
            };
        }

        function renderAnalyticsTopCards() {
            const topCardsTbody = document.getElementById('top-cards-table-body');
            const raritySelect = document.getElementById('analytics-top-cards-rarity');
            const selectedRarity = raritySelect ? raritySelect.value : 'ALL';

            const filteredCars = selectedRarity === 'ALL'
                ? cachedAnalyticsCarCounts
                : cachedAnalyticsCarCounts.filter(c => (c.rarity || '').toLowerCase() === selectedRarity.toLowerCase());

            const sortedTopCars = [...filteredCars]
                .sort((a, b) => (b.count - a.count) || ((b.currentRq || 0) - (a.currentRq || 0)))
                .slice(0, 10);

            if (sortedTopCars.length === 0) {
                const msg = selectedRarity === 'ALL' ? 'No data' : `No ${selectedRarity} cards packed yet`;
                topCardsTbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-500">${escapeHtmlText(msg)}</td></tr>`;
                return;
            }

            topCardsTbody.innerHTML = sortedTopCars.map((car, idx) => {
                const cfg = getRarityClass(car.rarity);
                const rankMedals = ['🥇', '🥈', '🥉'];
                const rankDisplay = idx < 3 ? rankMedals[idx] : `#${idx + 1}`;
                return `
                    <tr class="hover:bg-slate-800/50 transition">
                        <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-300">${rankDisplay}</td>
                        <td class="py-2 px-2.5 font-medium text-slate-100 truncate max-w-[160px]" title="${escapeHtmlText(car.name)}">${escapeHtmlText(car.name)}</td>
                        <td class="py-2 px-2.5 text-right font-mono ${cfg.text}">${car.currentRq}</td>
                        <td class="py-2 px-2.5"><span class="px-1.5 py-0.5 rounded text-[9px] font-semibold ${cfg.badge}">${escapeHtmlText(car.rarity)}</span></td>
                        <td class="py-2 px-2.5 text-right font-mono font-bold text-emerald-400">${car.count}</td>
                    </tr>
                `;
            }).join('');
        }

        function renderLuckTimelineCanvas(pulls) {
            const canvas = document.getElementById('luckTimelineCanvas');
            const tooltip = document.getElementById('luckChartTooltip');
            const summaryEl = document.getElementById('luck-timeline-summary');
            if (!canvas) return;

            const ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            ctx.scale(dpr, dpr);

            const width = rect.width;
            const height = rect.height;
            ctx.clearRect(0, 0, width, height);

            const padding = { left: 48, right: 18, top: 16, bottom: 24 };
            const plotW = Math.max(10, width - padding.left - padding.right);
            const plotH = Math.max(10, height - padding.top - padding.bottom);

            // Group into chronological packs
            const groupsMap = {};
            pulls.forEach(p => {
                const gid = p.pack_group_id || p.id;
                if (!groupsMap[gid]) {
                    groupsMap[gid] = {
                        gid,
                        date: p.date || '',
                        created_at: p.created_at || '',
                        pulls: []
                    };
                }
                groupsMap[gid].pulls.push(p);
            });

            const orderedPacks = Object.values(groupsMap).sort((a, b) => {
                const dc = (a.date || '').localeCompare(b.date || '');
                if (dc !== 0) return dc;
                return String(a.created_at || '').localeCompare(String(b.created_at || ''));
            });

            const modeSelect = document.getElementById('luck-window-select');
            const mode = modeSelect ? modeSelect.value : 'cumulative';
            const rollingWindow = mode === '20' ? 20 : (mode === '50' ? 50 : null);
            const modeLabel = rollingWindow ? rollingWindow + '-Pack Rolling' : 'Cumulative';
            const packStats = orderedPacks.map(grp => {
                const exp = computeExpectedCountsForPulls(grp.pulls);
                return {
                    date: grp.date,
                    actualHigh: grp.pulls.filter(p => ["Legendary", "Epic", "Ultra Rare"].includes(p.car_rarity)).length,
                    expectedHigh: (exp["Legendary"] || 0) + (exp["Epic"] || 0) + (exp["Ultra Rare"] || 0)
                };
            });

            const points = [];
            let runningActual = 0;
            let runningExpected = 0;
            for (let idx = 0; idx < packStats.length; idx++) {
                runningActual += packStats[idx].actualHigh;
                runningExpected += packStats[idx].expectedHigh;
                let actualHigh = runningActual;
                let expectedHigh = runningExpected;
                let windowPacks = idx + 1;

                if (rollingWindow) {
                    const startIndex = Math.max(0, idx - rollingWindow + 1);
                    actualHigh = 0;
                    expectedHigh = 0;
                    windowPacks = idx - startIndex + 1;
                    for (let j = startIndex; j <= idx; j++) {
                        actualHigh += packStats[j].actualHigh;
                        expectedHigh += packStats[j].expectedHigh;
                    }
                }

                if (expectedHigh > 0) {
                    points.push({
                        index: idx + 1,
                        date: packStats[idx].date,
                        luck: (actualHigh / expectedHigh) * 100,
                        actualHigh: actualHigh,
                        expectedHigh: expectedHigh,
                        windowPacks: windowPacks
                    });
                }
            }

            if (points.length === 0) {
                if (summaryEl) summaryEl.textContent = '';
                ctx.fillStyle = '#94a3b8';
                ctx.font = '11px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Not enough pack data with high-rarity odds to plot luck over time.', padding.left + plotW / 2, padding.top + plotH / 2);
                return;
            }

            // Sample up to 160 points evenly if large dataset for smooth rendering & hover
            const maxPts = 160;
            const plotPoints = points.length > maxPts
                ? points.filter((_, i) => i % Math.ceil(points.length / maxPts) === 0 || i === points.length - 1)
                : points;

            const latest = points[points.length - 1];
            if (summaryEl) {
                summaryEl.textContent = 'Latest ' + modeLabel + ': ' + latest.luck.toFixed(1) +
                    '% (' + latest.actualHigh + ' actual vs ' + latest.expectedHigh.toFixed(1) +
                    ' expected across ' + latest.windowPacks + ' packs)';
            }

            const vals = plotPoints.map(p => p.luck);
            const minVal = Math.max(0, Math.floor((Math.min(...vals, 100) - 10) / 25) * 25);
            const maxVal = Math.max(150, Math.ceil((Math.max(...vals, 100) + 10) / 25) * 25);
            const span = Math.max(25, maxVal - minVal);

            const toY = v => padding.top + plotH - ((v - minVal) / span) * plotH;
            const toX = i => plotPoints.length === 1
                ? padding.left + plotW / 2
                : padding.left + (i / (plotPoints.length - 1)) * plotW;

            // Grid lines
            ctx.font = '9px monospace';
            ctx.textAlign = 'right';
            const ticks = 4;
            for (let t = 0; t <= ticks; t++) {
                const v = minVal + (span * t) / ticks;
                const y = toY(v);
                ctx.strokeStyle = '#1e293b';
                ctx.setLineDash([]);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(padding.left, y);
                ctx.lineTo(width - padding.right, y);
                ctx.stroke();

                ctx.fillStyle = '#64748b';
                ctx.fillText(`${Math.round(v)}%`, padding.left - 6, y + 3);
            }

            // 100% baseline line
            if (100 >= minVal && 100 <= maxVal) {
                const baseY = toY(100);
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
                ctx.setLineDash([4, 4]);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(padding.left, baseY);
                ctx.lineTo(width - padding.right, baseY);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Line path
            ctx.strokeStyle = latest.luck >= 100 ? '#34d399' : '#fbbf24';
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.beginPath();
            plotPoints.forEach((pt, i) => {
                const x = toX(i);
                const y = toY(pt.luck);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            });
            ctx.stroke();

            // X-axis start & end date labels
            ctx.fillStyle = '#64748b';
            ctx.font = '9px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(formatDisplayDate(plotPoints[0].date), padding.left, height - 6);
            ctx.textAlign = 'right';
            ctx.fillText(formatDisplayDate(plotPoints[plotPoints.length - 1].date), width - padding.right, height - 6);

            const hitNodes = plotPoints.map((pt, i) => ({
                x: toX(i),
                y: toY(pt.luck),
                ...pt
            }));

            canvas.onmousemove = function(e) {
                if (!tooltip) return;
                const r = canvas.getBoundingClientRect();
                const mx = e.clientX - r.left;
                const my = e.clientY - r.top;

                let nearest = null;
                let bestDist = 18;
                hitNodes.forEach(n => {
                    const d = Math.hypot(mx - n.x, my - n.y);
                    if (d < bestDist) {
                        bestDist = d;
                        nearest = n;
                    }
                });

                if (nearest) {
                    const pointLabel = rollingWindow
                        ? 'Last ' + nearest.windowPacks + ' packs ending at #' + nearest.index
                        : 'Pack #' + nearest.index;
                    tooltip.innerHTML =
                        '<div class="font-bold text-slate-200">' + pointLabel + ' (' + formatDisplayDate(nearest.date) + ')</div>' +
                        '<div class="text-emerald-400 font-bold">Luck: ' + nearest.luck.toFixed(1) + '%</div>' +
                        '<div class="text-slate-400">High-Rarity: ' + nearest.actualHigh + ' / ' + nearest.expectedHigh.toFixed(1) + '</div>';
                    tooltip.classList.remove('hidden');
                    let lx = nearest.x - tooltip.offsetWidth / 2;
                    let ly = nearest.y - tooltip.offsetHeight - 8;
                    if (lx < 4) lx = 4;
                    if (lx + tooltip.offsetWidth > r.width - 4) lx = r.width - tooltip.offsetWidth - 4;
                    if (ly < 4) ly = nearest.y + 8;
                    tooltip.style.left = `${lx}px`;
                    tooltip.style.top = `${ly}px`;
                } else {
                    tooltip.classList.add('hidden');
                }
            };

            canvas.onmouseleave = function() {
                if (tooltip) tooltip.classList.add('hidden');
            };
        }

        function renderPackTierLuckTable(pulls) {
            const tbody = document.getElementById('pack-tier-luck-body');
            if (!tbody) return;
            if (!pulls || pulls.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-slate-500">No data available</td></tr>';
                return;
            }

            const byPackType = {};
            const packGroups = {};
            pulls.forEach(pull => {
                const groupId = pull.pack_group_id || pull.id;
                if (!packGroups[groupId]) packGroups[groupId] = [];
                packGroups[groupId].push(pull);
            });

            Object.values(packGroups).forEach(packPulls => {
                const packType = canonicalPackType(packPulls[0].pack_type) || 'Unknown';
                if (!byPackType[packType]) {
                    byPackType[packType] = {
                        packType: packType,
                        packs: 0,
                        cards: 0,
                        actualHigh: 0,
                        expectedHigh: 0,
                        peakRqTotal: 0
                    };
                }
                const stats = byPackType[packType];
                stats.packs++;
                stats.cards += packPulls.length;
                stats.actualHigh += packPulls.filter(pull =>
                    ['Legendary', 'Epic', 'Ultra Rare'].includes(pull.car_rarity)
                ).length;
                const expected = computeExpectedCountsForPulls(packPulls);
                stats.expectedHigh += (expected.Legendary || 0) + (expected.Epic || 0) + (expected['Ultra Rare'] || 0);
                stats.peakRqTotal += Math.max(0, ...packPulls.map(pull => Number(pull.car_rq) || 0));
            });

            const ordered = Object.values(byPackType).sort((a, b) => b.packs - a.packs || a.packType.localeCompare(b.packType));
            tbody.innerHTML = ordered.map(stats => {
                const luck = stats.expectedHigh > 0 ? (stats.actualHigh / stats.expectedHigh) * 100 : null;
                const luckClass = luck === null ? 'text-slate-500' : (luck >= 100 ? 'text-emerald-400' : 'text-amber-300');
                const luckText = luck === null ? '—' : luck.toFixed(1) + '%';
                const avgPeak = stats.packs > 0 ? (stats.peakRqTotal / stats.packs).toFixed(1) : '—';
                return '<tr class="hover:bg-slate-800/50 transition">' +
                    '<td class="py-2.5 px-3 font-medium text-slate-100">' + escapeHtmlText(stats.packType) + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono">' + stats.packs + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono">' + stats.cards + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono">' + stats.actualHigh + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono">' + stats.expectedHigh.toFixed(1) + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono font-bold ' + luckClass + '">' + luckText + '</td>' +
                    '<td class="py-2.5 px-3 text-right font-mono">' + avgPeak + '</td>' +
                    '</tr>';
            }).join('');
        }

                async function loadAnalyticsData() {
            const tbody = document.getElementById('analytics-table-body');
            tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-500">Fetching active records from database...</td></tr>';

            const allData = await fetchAllDatabasePulls();

            if (allData.length === 0) {
                cachedAnalyticsCarCounts = [];
                tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-500">No data available for analytics yet</td></tr>';
                document.getElementById('stat-total-cards').textContent = '0';
                document.getElementById('stat-packs-opened').textContent = '0';
                document.getElementById('stat-packs-subtitle').textContent = 'Packs opened';
                document.getElementById('stat-this-week').textContent = '0';
                document.getElementById('stat-best-pull').innerHTML = '<div class="text-slate-500 text-xs">None</div>';
                document.getElementById('stat-luck-factor').textContent = '100.0%';
                document.getElementById('rarity-bars-container').innerHTML = '<div class="text-xs text-slate-500 text-center py-4">No data</div>';
                document.getElementById('top-cards-table-body').innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500">No data</td></tr>';
                renderLuckTimelineCanvas([]);
                renderPackTierLuckTable([]);
                return;
            }

            const totalCards = allData.length;
            renderPackTierLuckTable(allData);

            const packGroups = {};
            allData.forEach(pull => {
                const groupId = pull.pack_group_id || pull.id;
                if (!packGroups[groupId]) packGroups[groupId] = [];
                packGroups[groupId].push(pull);
            });

            const uniquePacks = Object.keys(packGroups).length;

            let earliestDate = null;
            allData.forEach(p => {
                if (p.date && (!earliestDate || p.date < earliestDate)) {
                    earliestDate = p.date;
                }
            });

            const now = new Date();
            const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            let packsThisWeek = 0;
            Object.values(packGroups).forEach(groupPulls => {
                const sampleDate = groupPulls[0].date ? new Date(groupPulls[0].date) : null;
                if (sampleDate && sampleDate >= sevenDaysAgo) {
                    packsThisWeek++;
                }
            });

            const rarityRank = { "Legendary": 4, "Epic": 3, "Ultra Rare": 2, "Super Rare": 1, "Rare": 0, "Uncommon": 0, "Common": 0 };
            const sortedByBest = [...allData].sort((a, b) => {
                const scoreA = ((a.car_rq || 0) * 10) + (rarityRank[a.car_rarity] || 0);
                const scoreB = ((b.car_rq || 0) * 10) + (rarityRank[b.car_rarity] || 0);
                return scoreB - scoreA;
            });

            const top3 = sortedByBest.slice(0, 3);
            const bestEl = document.getElementById('stat-best-pull');
            if (top3.length > 0) {
                const medals = ['🥇 1st', '🥈 2nd', '🥉 3rd'];
                bestEl.innerHTML = top3.map((pull, idx) => {
                    const cfg = getRarityClass(pull.car_rarity);
                    return `
                        <div class="flex items-center justify-between text-xs bg-slate-950/60 border border-slate-700/80 px-3 py-2 rounded gap-2 overflow-hidden">
                            <div class="flex items-center gap-2 min-w-0 truncate">
                                <span class="font-mono font-bold text-slate-400">${medals[idx]}</span>
                                <span class="truncate font-medium text-slate-100" title="${escapeHtmlText(pull.car_name)}">${escapeHtmlText(pull.car_name)}</span>
                            </div>
                            <span class="font-mono font-bold whitespace-nowrap text-xs ${cfg.text}">RQ ${pull.car_rq || 0}</span>
                        </div>
                    `;
                }).join('');
            } else {
                bestEl.innerHTML = '<div class="text-slate-500 text-xs">None</div>';
            }

            document.getElementById('stat-total-cards').textContent = totalCards;
            document.getElementById('stat-packs-opened').textContent = uniquePacks;
            document.getElementById('stat-packs-subtitle').textContent = earliestDate ? `since ${formatDisplayDate(earliestDate)}` : 'Packs opened';
            document.getElementById('stat-this-week').textContent = packsThisWeek;

            // Top 10 Most Packed Cards
            const allCars = await fetchAllDatabaseCars();
            const carsById = {};
            const carsByName = {};
            allCars.forEach(c => {
                if (c.id) carsById[String(c.id).trim()] = c;
                const cleanName = (c.name || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
                if (cleanName && !carsByName[cleanName]) {
                    carsByName[cleanName] = c;
                }
            });

            const carCountsMap = {};
            allData.forEach(p => {
                const rawName = (p.car_name || 'Unknown').trim();
                const normalizedName = rawName.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
                const displayName = rawName.replace(/\s*\([^)]*\)/g, '').trim();
                const matchedCar = (p.car_id && carsById[String(p.car_id).trim()]) || carsByName[normalizedName] || null;

                const groupKey = matchedCar ? String(matchedCar.id) : normalizedName;
                const liveName = matchedCar ? matchedCar.name : displayName;
                const liveRq = matchedCar && matchedCar.rq !== null && matchedCar.rq !== undefined ? matchedCar.rq : (p.car_rq || 0);
                const liveRarity = matchedCar && matchedCar.rarity ? matchedCar.rarity : (p.car_rarity || 'Common');

                if (!carCountsMap[groupKey]) {
                    carCountsMap[groupKey] = {
                        name: liveName,
                        count: 0,
                        currentRq: liveRq,
                        rarity: liveRarity
                    };
                }
                carCountsMap[groupKey].count++;
                carCountsMap[groupKey].name = liveName;
                carCountsMap[groupKey].currentRq = liveRq;
                carCountsMap[groupKey].rarity = liveRarity;
            });

            cachedAnalyticsCarCounts = Object.values(carCountsMap);
            renderAnalyticsTopCards();

            // Render charts
            renderLuckTimelineCanvas(allData);
            renderRqAnalyticsCanvas(allData);

            const actualCounts = { "Legendary": 0, "Epic": 0, "Ultra Rare": 0, "Super Rare": 0, "Rare": 0, "Uncommon": 0, "Common": 0 };
            allData.forEach(pull => {
                const r = pull.car_rarity;
                if (actualCounts[r] !== undefined) actualCounts[r]++;
            });

            const expectedCounts = computeExpectedCountsForPulls(allData);
            const rarities = ["Legendary", "Epic", "Ultra Rare", "Super Rare", "Rare", "Uncommon", "Common"];

            let globalMax = 1;
            rarities.forEach(r => {
                if (actualCounts[r] > globalMax) globalMax = actualCounts[r];
                if ((expectedCounts[r] || 0) > globalMax) globalMax = expectedCounts[r];
            });

            let barsHtml = '';
            rarities.forEach(rarity => {
                const count = actualCounts[rarity];
                const expected = expectedCounts[rarity] || 0;
                const actPctWidth = count === 0 ? 0 : Math.min(100, Math.max(2, (count / globalMax) * 100));
                const expPosPct = Math.min(100, Math.max(0, (expected / globalMax) * 100));
                const cfg = getRarityClass(rarity);

                barsHtml += `
                    <div class="space-y-1">
                        <div class="flex justify-between text-xs">
                            <span class="font-medium ${cfg.text}">${rarity}</span>
                            <span class="font-mono font-bold text-slate-100">${count} / ${expected.toFixed(1)}</span>
                        </div>
                        <div class="w-full bg-slate-800 rounded-full h-2.5 relative overflow-hidden">
                            <div class="h-2.5 rounded-full transition-all duration-500 absolute left-0 top-0" style="width: ${actPctWidth}%; background-color: ${cfg.hex};"></div>
                            <div class="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)] z-10" style="left: ${expPosPct}%;" title="Expected: ${expected.toFixed(1)}"></div>
                        </div>
                    </div>
                `;
            });
            document.getElementById('rarity-bars-container').innerHTML = barsHtml;

            let html = '';
            let totalActualHighRarity = 0;
            let totalExpectedHighRarity = 0;

            rarities.forEach(rarity => {
                const actual = actualCounts[rarity];
                const actualPct = ((actual / totalCards) * 100).toFixed(2);
                const expected = expectedCounts[rarity] || 0;
                const expectedPct = ((expected / totalCards) * 100).toFixed(2);
                const variance = (parseFloat(actualPct) - parseFloat(expectedPct)).toFixed(2);
                const varColor = variance >= 0 ? 'text-emerald-400' : 'text-red-400';
                const cfg = getRarityClass(rarity);

                if (['Legendary', 'Epic', 'Ultra Rare'].includes(rarity)) {
                    totalActualHighRarity += actual;
                    totalExpectedHighRarity += expected;
                }

                html += `
                    <tr class="hover:bg-slate-800/50 transition">
                        <td class="py-3 px-3 font-medium ${cfg.text}">${rarity}</td>
                        <td class="py-3 px-3 text-right font-mono">${actual}</td>
                        <td class="py-3 px-3 text-right font-mono">${actualPct}%</td>
                        <td class="py-3 px-3 text-right font-mono text-slate-400">${expected.toFixed(1)}</td>
                        <td class="py-3 px-3 text-right font-mono text-slate-400">${expectedPct}%</td>
                        <td class="py-3 px-3 text-right font-mono ${varColor}">${variance > 0 ? '+' : ''}${variance}%</td>
                    </tr>
                `;
            });

            tbody.innerHTML = html;

            let luckFactor = 100;
            if (totalExpectedHighRarity > 0) {
                luckFactor = ((totalActualHighRarity / totalExpectedHighRarity) * 100).toFixed(1);
            }
            const luckEl = document.getElementById('stat-luck-factor');
            luckEl.textContent = `${luckFactor}%`;
            luckEl.className = `text-2xl font-bold font-mono ${luckFactor >= 100 ? 'text-emerald-400' : 'text-amber-400'}`;
        }

        function getRarityColorForRq(rq) {
            if (rq >= 80) return '#fbbf24';
            if (rq >= 65) return '#c084fc';
            if (rq >= 50) return '#f87171';
            if (rq >= 40) return '#fde047';
            if (rq >= 30) return '#60a5fa';
            if (rq >= 20) return '#4ade80';
            return '#9ca3af';
        }

        function renderRqAnalyticsCanvas(pulls) {
            const canvas = document.getElementById('rqAnalyticsCanvas');
            const xaxisContainer = document.getElementById('rq-xaxis-labels');
            const tooltip = document.getElementById('rqChartTooltip');
            if (!canvas) return;

            const ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();

            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            ctx.scale(dpr, dpr);

            const width = rect.width;
            const height = rect.height;

            ctx.clearRect(0, 0, width, height);

            const padding = { left: 45, right: 20, top: 15, bottom: 10 };
            const plotWidth = width - padding.left - padding.right;
            const plotHeight = height - padding.top - padding.bottom;

            const PACK_ORDER = [
                "Plastic", "Steel", "Aluminium", "Racing Pack", "Ceramic Lite",
                "Ceramic", "Carbon Fiber", "Super Carbon", "Platinum",
                "Titanium", "Sapphire", "Diamond", "Black Diamond"
            ];

            const packStats = {};
            PACK_ORDER.forEach(pt => {
                packStats[pt] = { totalRqSum: 0, cardCount: 0, maxRq: 0 };
            });

            pulls.forEach(p => {
                const pt = canonicalPackType(p.pack_type);
                if (packStats[pt]) {
                    const rq = p.car_rq || 0;
                    packStats[pt].totalRqSum += rq;
                    packStats[pt].cardCount++;
                    if (rq > packStats[pt].maxRq) packStats[pt].maxRq = rq;
                }
            });

            const packGroups = {};
            pulls.forEach(p => {
                const pt = canonicalPackType(p.pack_type);
                const groupId = p.pack_group_id || p.id;
                if (!packGroups[groupId]) packGroups[groupId] = { pt: pt, max: 0 };
                const rq = p.car_rq || 0;
                if (rq > packGroups[groupId].max) packGroups[groupId].max = rq;
            });

            const packGroupPeaks = {};
            const packOpenedCounts = {};
            PACK_ORDER.forEach(pt => {
                packGroupPeaks[pt] = [];
                packOpenedCounts[pt] = 0;
            });
            Object.values(packGroups).forEach(g => {
                if (packGroupPeaks[g.pt]) {
                    packGroupPeaks[g.pt].push(g.max);
                    packOpenedCounts[g.pt]++;
                }
            });

            const activePacks = PACK_ORDER.filter(pt => packStats[pt].cardCount > 0);
            const maxRqLimit = 100;

            const rarityThresholds = [
                { rq: 20, color: 'rgba(74, 222, 128, 0.45)' },
                { rq: 30, color: 'rgba(96, 165, 250, 0.45)' },
                { rq: 40, color: 'rgba(253, 224, 71, 0.45)' },
                { rq: 50, color: 'rgba(248, 113, 113, 0.45)' },
                { rq: 65, color: 'rgba(192, 132, 252, 0.45)' },
                { rq: 80, color: 'rgba(251, 191, 36, 0.45)' }
            ];

            const thresholdRqSet = new Set(rarityThresholds.map(t => t.rq));

            ctx.lineWidth = 1;
            ctx.font = '9px monospace';
            ctx.textAlign = 'right';

            for (let rq = 0; rq <= 100; rq += 10) {
                const y = padding.top + plotHeight - (rq / maxRqLimit) * plotHeight;

                if (thresholdRqSet.has(rq)) {
                    const threshold = rarityThresholds.find(t => t.rq === rq);
                    ctx.strokeStyle = threshold ? threshold.color : '#334155';
                    ctx.setLineDash([4, 4]);
                } else {
                    ctx.strokeStyle = '#1e293b';
                    ctx.setLineDash([]);
                }

                ctx.beginPath();
                ctx.moveTo(padding.left, y);
                ctx.lineTo(width - padding.right, y);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#64748b';
                ctx.fillText(rq, padding.left - 6, y + 3);
            }

            if (activePacks.length === 0) {
                ctx.fillStyle = '#94a3b8';
                ctx.font = '11px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('No pack data available yet. Open a pack to see analytics.', padding.left + plotWidth / 2, padding.top + plotHeight / 2);
                if (xaxisContainer) xaxisContainer.innerHTML = '';
                if (tooltip) tooltip.classList.add('hidden');
                return;
            }

            const clusterWidth = plotWidth / activePacks.length;
            const barWidth = Math.min(11, Math.max(3, (clusterWidth - 10) / 3));

            const interactiveBars = [];

            activePacks.forEach((pt, i) => {
                const stats = packStats[pt];
                const avgTotal = stats.cardCount > 0 ? (stats.totalRqSum / stats.cardCount).toFixed(1) : 0;

                const peaks = packGroupPeaks[pt];
                const avgPeak = peaks.length > 0 ? (peaks.reduce((a, b) => a + b, 0) / peaks.length).toFixed(1) : 0;
                const maxVal = stats.maxRq;

                const clusterCenter = padding.left + i * clusterWidth + clusterWidth / 2;

                const bars = [
                    { label: 'Avg Total RQ', val: parseFloat(avgTotal), color: getRarityColorForRq(parseFloat(avgTotal)), offset: -1.0 },
                    { label: 'Avg Peak RQ', val: parseFloat(avgPeak), color: getRarityColorForRq(parseFloat(avgPeak)), offset: 0.0 },
                    { label: 'All-Time High RQ', val: parseFloat(maxVal), color: getRarityColorForRq(parseFloat(maxVal)), offset: 1.0 }
                ];

                bars.forEach(bar => {
                    const barHeight = (Math.min(100, Math.max(0, bar.val)) / maxRqLimit) * plotHeight;
                    const x = clusterCenter + bar.offset * barWidth - (barWidth / 2);
                    const y = padding.top + plotHeight - barHeight;

                    ctx.fillStyle = bar.color;
                    ctx.fillRect(x, y, barWidth, barHeight);

                    interactiveBars.push({
                        x: x,
                        y: y,
                        w: barWidth,
                        h: barHeight,
                        pack: pt,
                        label: bar.label,
                        value: bar.val
                    });
                });
            });

            canvas.onmousemove = function(e) {
                if (!tooltip) return;
                const r = canvas.getBoundingClientRect();
                const mouseX = e.clientX - r.left;
                const mouseY = e.clientY - r.top;

                let foundBar = null;
                for (const b of interactiveBars) {
                    if (mouseX >= b.x && mouseX <= b.x + b.w && mouseY >= b.y && mouseY <= b.y + b.h) {
                        foundBar = b;
                        break;
                    }
                }

                if (foundBar) {
                    tooltip.innerHTML = `
                        <div class="font-bold text-slate-200">${foundBar.pack}</div>
                        <div class="text-slate-400">${foundBar.label}: <span class="text-emerald-400 font-bold">${foundBar.value}</span></div>
                    `;
                    tooltip.classList.remove('hidden');

                    const tooltipWidth = tooltip.offsetWidth;
                    let leftPos = foundBar.x + foundBar.w / 2 - tooltipWidth / 2;
                    let topPos = foundBar.y - 32;

                    if (leftPos < 0) leftPos = 4;
                    if (leftPos + tooltipWidth > r.width) leftPos = r.width - tooltipWidth - 4;
                    if (topPos < 0) topPos = foundBar.y + 10;

                    tooltip.style.left = `${leftPos}px`;
                    tooltip.style.top = `${topPos}px`;
                } else {
                    tooltip.classList.add('hidden');
                }
            };

            canvas.onmouseleave = function() {
                if (tooltip) tooltip.classList.add('hidden');
            };

            if (xaxisContainer) {
                xaxisContainer.style.gridTemplateColumns = `repeat(${activePacks.length}, minmax(0, 1fr))`;
                xaxisContainer.innerHTML = activePacks.map(pt => `
                    <div class="text-center text-[9px] font-mono break-words leading-tight px-0.5" title="${pt}">
                        <div class="text-slate-400 truncate">${pt}</div>
                        <div class="text-emerald-400 font-bold">${packOpenedCounts[pt]} ${packOpenedCounts[pt] === 1 ? 'pack' : 'packs'}</div>
                    </div>
                `).join('');
            }
        }

        async function loadCalendarData() {
            if (cachedAllPulls.length === 0) {
                await fetchAllDatabasePulls();
            }
            renderCalendarHeatmap();
        }

        function setCalendarViewMode(mode) {
            calendarViewMode = mode;
            const btnMonth = document.getElementById('cal-mode-month');
            const btnYear = document.getElementById('cal-mode-year');
            const navMonth = document.getElementById('cal-month-nav');

            if (mode === 'month') {
                btnMonth.className = "px-3 py-1 rounded bg-emerald-600 text-white font-bold transition";
                btnYear.className = "px-3 py-1 rounded text-slate-400 hover:text-slate-200 transition";
                navMonth.classList.remove('hidden');
            } else {
                btnYear.className = "px-3 py-1 rounded bg-emerald-600 text-white font-bold transition";
                btnMonth.className = "px-3 py-1 rounded text-slate-400 hover:text-slate-200 transition";
                navMonth.classList.add('hidden');
            }
            renderCalendarHeatmap();
        }

        function changeCalendarMonth(direction) {
            currentCalendarMonth += direction;
            if (currentCalendarMonth > 11) {
                currentCalendarMonth = 0;
                currentCalendarYear++;
            } else if (currentCalendarMonth < 0) {
                currentCalendarMonth = 11;
                currentCalendarYear--;
            }
            renderCalendarHeatmap();
        }

        function selectCalendarDate(dateStr) {
            selectedCalendarDate = dateStr;
            renderCalendarHeatmap();
        }

        function renderCalendarHeatmap() {
            const container = document.getElementById('calendar-display-container');
            container.innerHTML = '';

            const rarityOrder = ["Legendary", "Epic", "Ultra Rare", "Super Rare", "Rare", "Uncommon", "Common"];
            const activeFilters = {};
            rarityOrder.forEach(r => {
                const chk = document.getElementById(`cal-filter-${r.replace(/\s+/g, '-')}`);
                activeFilters[r] = chk ? chk.checked : true;
            });

            // All active pulls by date for accurate pack-level luck calculation
            const allDayPullsMap = {};
            cachedAllPulls.forEach(p => {
                if (!p.date) return;
                if (!allDayPullsMap[p.date]) allDayPullsMap[p.date] = [];
                allDayPullsMap[p.date].push(p);
            });

            // Filtered pulls by date for heatmap display
            const dayPullsMap = {};
            cachedAllPulls.forEach(p => {
                if (!p.date) return;
                if (activeFilters[p.car_rarity] === false) return;
                if (!dayPullsMap[p.date]) dayPullsMap[p.date] = [];
                dayPullsMap[p.date].push(p);
            });

            const rarityScore = { "Legendary": 6, "Epic": 5, "Ultra Rare": 4, "Super Rare": 3, "Rare": 2, "Uncommon": 1, "Common": 0 };
            const rarityBgColors = {
                "Legendary": "bg-amber-500/20 border-amber-500/60 text-amber-300",
                "Epic": "bg-purple-500/20 border-purple-500/60 text-purple-300",
                "Ultra Rare": "bg-red-500/20 border-red-500/60 text-red-300",
                "Super Rare": "bg-yellow-400/20 border-yellow-400/60 text-yellow-200",
                "Rare": "bg-blue-500/20 border-blue-500/60 text-blue-300",
                "Uncommon": "bg-green-500/20 border-green-500/60 text-green-300",
                "Common": "bg-slate-700/30 border-slate-700 text-slate-400"
            };

            const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

            // Period Luck Factor in header
            const periodLuckEl = document.getElementById('calendar-period-luck');
            if (calendarViewMode === 'month') {
                const prefix = `${currentCalendarYear}-${String(currentCalendarMonth + 1).padStart(2, '0')}`;
                const monthPulls = cachedAllPulls.filter(p => (p.date || '').startsWith(prefix));
                const luckRes = calcHighRarityLuck(monthPulls);
                if (luckRes.pct === null) {
                    periodLuckEl.textContent = `${monthNames[currentCalendarMonth].slice(0, 3)} Luck: —`;
                    periodLuckEl.className = "bg-slate-900 border border-slate-700 px-3 py-1.5 rounded text-xs font-mono text-slate-400";
                } else {
                    periodLuckEl.textContent = `${monthNames[currentCalendarMonth].slice(0, 3)} Luck: ${luckRes.pct.toFixed(1)}%`;
                    periodLuckEl.className = `bg-slate-900 border border-slate-700 px-3 py-1.5 rounded text-xs font-mono font-bold ${luckRes.pct >= 100 ? 'text-emerald-400' : 'text-amber-400'}`;
                }
            } else {
                const yrPrefix = `${currentCalendarYear}-`;
                const yrPulls = cachedAllPulls.filter(p => (p.date || '').startsWith(yrPrefix));
                const luckRes = calcHighRarityLuck(yrPulls);
                if (luckRes.pct === null) {
                    periodLuckEl.textContent = `${currentCalendarYear} Luck: —`;
                    periodLuckEl.className = "bg-slate-900 border border-slate-700 px-3 py-1.5 rounded text-xs font-mono text-slate-400";
                } else {
                    periodLuckEl.textContent = `${currentCalendarYear} Luck: ${luckRes.pct.toFixed(1)}%`;
                    periodLuckEl.className = `bg-slate-900 border border-slate-700 px-3 py-1.5 rounded text-xs font-mono font-bold ${luckRes.pct >= 100 ? 'text-emerald-400' : 'text-amber-400'}`;
                }
            }

            renderSelectedDayPanel(
                dayPullsMap[selectedCalendarDate] || [],
                allDayPullsMap[selectedCalendarDate] || [],
                selectedCalendarDate
            );

            if (calendarViewMode === 'month') {
                document.getElementById('calendar-month-label').textContent = `${monthNames[currentCalendarMonth]} ${currentCalendarYear}`;

                const monthWrapper = document.createElement('div');
                monthWrapper.className = "bg-slate-900 border border-slate-700 p-5 rounded-lg space-y-4";

                const headers = document.createElement('div');
                headers.className = "grid grid-cols-7 text-center font-mono text-xs text-slate-400 pb-2 border-b border-slate-800";
                headers.innerHTML = '<div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div><div>Sun</div>';
                monthWrapper.appendChild(headers);

                const grid = document.createElement('div');
                grid.className = "grid grid-cols-7 gap-2";

                const firstDay = new Date(currentCalendarYear, currentCalendarMonth, 1);
                const lastDay = new Date(currentCalendarYear, currentCalendarMonth + 1, 0);

                let startOffset = firstDay.getDay() - 1;
                if (startOffset === -1) startOffset = 6;

                for (let i = 0; i < startOffset; i++) {
                    const blank = document.createElement('div');
                    blank.className = "h-14 bg-slate-900/30 rounded border border-slate-800/30 opacity-20";
                    grid.appendChild(blank);
                }

                for (let day = 1; day <= lastDay.getDate(); day++) {
                    const mm = String(currentCalendarMonth + 1).padStart(2, '0');
                    const dd = String(day).padStart(2, '0');
                    const dateStr = `${currentCalendarYear}-${mm}-${dd}`;

                    const dayPulls = dayPullsMap[dateStr] || [];
                    const dayLuck = calcHighRarityLuck(allDayPullsMap[dateStr] || []);
                    const cell = document.createElement('div');

                    const isSelected = (dateStr === selectedCalendarDate);
                    const selectedRing = isSelected ? "ring-2 ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.5)] z-10" : "";

                    if (dayPulls.length === 0) {
                        cell.className = `h-14 bg-slate-900 border border-slate-800/80 rounded p-1 flex flex-col justify-between text-[10px] text-slate-600 font-mono cursor-pointer hover:border-slate-600 transition ${selectedRing}`;
                        cell.innerHTML = `<span>${day}</span><span class="text-center">-</span>`;
                    } else {
                        let bestPull = dayPulls[0];
                        let maxVal = rarityScore[bestPull.car_rarity] || 0;
                        dayPulls.forEach(p => {
                            const val = rarityScore[p.car_rarity] || 0;
                            if (val > maxVal) { maxVal = val; bestPull = p; }
                        });

                        const colorClass = rarityBgColors[bestPull.car_rarity] || rarityBgColors["Common"];
                        const rqCfg = getRarityClass(bestPull.car_rarity);
                        const luckTag = dayLuck.pct !== null ? `<span class="text-[8px] text-slate-300/90">${Math.round(dayLuck.pct)}%</span>` : '';
                        cell.className = `h-14 rounded border p-1 flex flex-col justify-between text-[10px] font-mono cursor-pointer transition hover:scale-105 shadow-sm ${colorClass} ${selectedRing}`;

                        cell.innerHTML = `
                            <div class="flex justify-between font-bold items-center">
                                <span>${day}</span>
                                <span class="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-950/75 ${rqCfg.text} border border-slate-700/80">RQ ${bestPull.car_rq}</span>
                            </div>
                            <div class="flex justify-between items-center gap-1">
                                <span class="truncate text-[9px] font-semibold" title="${escapeHtmlText(bestPull.car_name)}">${escapeHtmlText(bestPull.car_name)}</span>
                                ${luckTag}
                            </div>
                        `;
                    }

                    cell.onclick = () => selectCalendarDate(dateStr);
                    grid.appendChild(cell);
                }

                monthWrapper.appendChild(grid);
                container.appendChild(monthWrapper);
            } else {
                const yearGrid = document.createElement('div');
                yearGrid.className = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4";

                for (let m = 0; m < 12; m++) {
                    const mBox = document.createElement('div');
                    mBox.className = "bg-slate-900 border border-slate-700 p-3 rounded-lg space-y-2";
                    mBox.innerHTML = `<div class="text-xs font-bold font-mono text-emerald-400 text-center">${monthNames[m]} ${currentCalendarYear}</div>`;

                    const mHeaders = document.createElement('div');
                    mHeaders.className = "grid grid-cols-7 text-center font-mono text-[9px] text-slate-500 border-b border-slate-800 pb-1";
                    mHeaders.innerHTML = '<div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div><div>S</div>';
                    mBox.appendChild(mHeaders);

                    const mDaysGrid = document.createElement('div');
                    mDaysGrid.className = "grid grid-cols-7 gap-1";

                    const firstDay = new Date(currentCalendarYear, m, 1);
                    const lastDay = new Date(currentCalendarYear, m + 1, 0);

                    let startOffset = firstDay.getDay() - 1;
                    if (startOffset === -1) startOffset = 6;

                    for (let i = 0; i < startOffset; i++) {
                        const blank = document.createElement('div');
                        blank.className = "h-5 bg-slate-950/20 opacity-10";
                        mDaysGrid.appendChild(blank);
                    }

                    for (let day = 1; day <= lastDay.getDate(); day++) {
                        const mm = String(m + 1).padStart(2, '0');
                        const dd = String(day).padStart(2, '0');
                        const dateStr = `${currentCalendarYear}-${mm}-${dd}`;

                        const dayPulls = dayPullsMap[dateStr] || [];
                        const dCell = document.createElement('div');

                        const isSelected = (dateStr === selectedCalendarDate);
                        const selectedRing = isSelected ? "ring-2 ring-emerald-400 z-10" : "";

                        if (dayPulls.length === 0) {
                            dCell.className = `h-5 bg-slate-950/40 rounded text-[8px] text-slate-700 font-mono flex items-center justify-center cursor-pointer hover:border-slate-600 transition ${selectedRing}`;
                            dCell.textContent = day;
                        } else {
                            let bestPull = dayPulls[0];
                            let maxVal = rarityScore[bestPull.car_rarity] || 0;
                            dayPulls.forEach(p => {
                                const val = rarityScore[p.car_rarity] || 0;
                                if (val > maxVal) { maxVal = val; bestPull = p; }
                            });

                            const colorClass = rarityBgColors[bestPull.car_rarity] || rarityBgColors["Common"];
                            dCell.className = `h-5 rounded text-[8px] font-mono font-bold flex items-center justify-center cursor-pointer transition hover:scale-110 ${colorClass} ${selectedRing}`;
                            dCell.textContent = day;
                        }

                        dCell.onclick = () => selectCalendarDate(dateStr);
                        mDaysGrid.appendChild(dCell);
                    }
                    mBox.appendChild(mDaysGrid);
                    yearGrid.appendChild(mBox);
                }
                container.appendChild(yearGrid);
            }
        }

        function renderSelectedDayPanel(filteredDayPulls, allDayPulls, dateStr) {
            document.getElementById('selected-day-title').textContent = formatDisplayDate(dateStr);
            document.getElementById('selected-day-sub').textContent = `${filteredDayPulls.length} ${filteredDayPulls.length === 1 ? 'car' : 'cars'} shown`;

            const badgeEl = document.getElementById('selected-day-badge');
            const pillsContainer = document.getElementById('selected-day-pills');
            const cardsContainer = document.getElementById('selected-day-cards-list');
            const luckValEl = document.getElementById('selected-day-luck-value');

            const dayLuck = calcHighRarityLuck(allDayPulls);
            if (dayLuck.pct === null) {
                luckValEl.textContent = '— (0.0 exp)';
                luckValEl.className = 'font-bold text-slate-400';
            } else {
                luckValEl.textContent = `${dayLuck.pct.toFixed(1)}% (${dayLuck.actualHigh}/${dayLuck.expectedHigh.toFixed(1)})`;
                luckValEl.className = `font-bold ${dayLuck.pct >= 100 ? 'text-emerald-400' : 'text-amber-400'}`;
            }

            if (filteredDayPulls.length === 0) {
                badgeEl.textContent = "No Pulls";
                badgeEl.className = "px-2 py-0.5 rounded text-xs font-mono bg-slate-800 text-slate-400 border border-slate-700";
                pillsContainer.innerHTML = '';
                cardsContainer.innerHTML = '<div class="text-xs text-slate-500 text-center py-6">No cars logged on this date.</div>';
                return;
            }

            const rarityOrder = ["Legendary", "Epic", "Ultra Rare", "Super Rare", "Rare", "Uncommon", "Common"];
            const rarityBadges = {
                "Legendary": "bg-amber-500/20 text-amber-300 border-amber-500/40",
                "Epic": "bg-purple-500/20 text-purple-300 border-purple-500/40",
                "Ultra Rare": "bg-red-500/20 text-red-300 border-red-500/40",
                "Super Rare": "bg-yellow-400/20 text-yellow-300 border-yellow-400/40",
                "Rare": "bg-blue-500/20 text-blue-300 border-blue-500/40",
                "Uncommon": "bg-green-500/20 text-green-300 border-green-500/40",
                "Common": "bg-slate-700/40 text-slate-400 border-slate-600"
            };

            let highestRarity = "Common";
            const counts = {};
            filteredDayPulls.forEach(p => {
                counts[p.car_rarity] = (counts[p.car_rarity] || 0) + 1;
            });

            for (const r of rarityOrder) {
                if (counts[r]) {
                    highestRarity = r;
                    break;
                }
            }

            const topCfg = getRarityClass(highestRarity);
            badgeEl.textContent = `Top: ${highestRarity}`;
            badgeEl.className = `px-2 py-0.5 rounded text-xs font-mono font-bold ${topCfg.badge}`;

            pillsContainer.innerHTML = rarityOrder.filter(r => counts[r]).map(r => `
                <span class="px-2 py-0.5 rounded border text-[10px] font-mono flex items-center gap-1.5 ${rarityBadges[r]}">
                    <span class="bg-black/60 px-1 rounded font-bold text-white">${counts[r]}x</span>
                    <span>${r}</span>
                </span>
            `).join('');

            const sortedPulls = [...filteredDayPulls].sort((a, b) => (b.car_rq || 0) - (a.car_rq || 0));

            cardsContainer.innerHTML = sortedPulls.map(pull => {
                const cfg = getRarityClass(pull.car_rarity);
                const slotText = pull.slot_number ? `<span class="text-[10px] text-slate-500 font-mono">Slot #${pull.slot_number}</span>` : '';
                return `
                    <div class="bg-slate-950/70 border border-slate-800 p-3 rounded-lg flex items-center justify-between gap-3 hover:border-slate-700 transition shadow-sm">
                        <div class="min-w-0 flex-1 space-y-0.5">
                            <div class="text-xs font-medium text-slate-100 truncate" title="${escapeHtmlText(pull.car_name)}">${escapeHtmlText(pull.car_name)}</div>
                            <div class="text-[10px] text-slate-400 font-mono flex items-center gap-2">
                                <span>${escapeHtmlText(canonicalPackType(pull.pack_type) || 'Pack')}</span>
                                ${slotText}
                            </div>
                        </div>
                        <div class="flex flex-col items-end gap-1 shrink-0">
                            <span class="font-mono font-bold text-xs ${cfg.text}">RQ ${pull.car_rq || 0}</span>
                            <span class="px-1.5 py-0.2 rounded text-[9px] font-semibold ${cfg.badge}">${escapeHtmlText(pull.car_rarity)}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // TAB 4: PACK SEARCH & ADVANCED FILTER
        function resetFilteredSearch() {
            document.getElementById('filter-pack-type').value = 'ALL';
            document.getElementById('filter-regular-type').value = 'ALL';
            document.getElementById('filter-flavour').value = 'ALL';
            document.getElementById('filter-obtained').value = 'ALL';
            document.getElementById('filter-rarity').value = 'ALL';
            document.getElementById('filter-rq-min').value = '';
            document.getElementById('filter-rq-max').value = '';
            document.getElementById('filter-date-from').value = '';
            document.getElementById('filter-date-to').value = '';
            document.getElementById('filter-keyword').value = '';
            filteredCurrentPage = 1;
            loadFilteredStatsSetup();
        }

        function updateFilteredFlavourOptions() {
            const selectedPackType = document.getElementById('filter-pack-type').value;
            const selectedRegular = document.getElementById('filter-regular-type').value;
            const flavourSelect = document.getElementById('filter-flavour');
            const currentFlavourVal = flavourSelect.value;

            const flavoursSet = new Set();
            cachedAllPulls.forEach(p => {
                if (selectedPackType !== 'ALL' && canonicalPackType(p.pack_type) !== selectedPackType) return;
                const rawSub = (p.pack_subtype || '').trim();
                const isReg = (rawSub.toLowerCase() === 'regular' || rawSub === '');
                if (selectedRegular === 'REGULAR' && !isReg) return;
                if (selectedRegular === 'SPECIAL' && isReg) return;
                if (rawSub) flavoursSet.add(rawSub);
            });

            flavourSelect.innerHTML = '<option value="ALL">All Flavours</option>';
            Array.from(flavoursSet).sort().forEach(fl => {
                const opt = document.createElement('option');
                opt.value = fl;
                opt.textContent = fl;
                if (fl === currentFlavourVal) opt.selected = true;
                flavourSelect.appendChild(opt);
            });
        }

        function handleFilteredPackTypeChange() {
            updateFilteredFlavourOptions();
            filteredCurrentPage = 1;
            loadFilteredStats();
        }

        async function loadFilteredStatsSetup() {
            const allData = cachedAllPulls.length > 0 ? cachedAllPulls : await fetchAllDatabasePulls();

            const packTypesSet = new Set();
            const obtainedSet = new Set();

            allData.forEach(p => {
                const pt = canonicalPackType(p.pack_type);
                if (pt) packTypesSet.add(pt);
                if (p.obtained) obtainedSet.add(p.obtained.trim());
            });

            const packSelect = document.getElementById('filter-pack-type');
            const currentPackVal = canonicalPackType(packSelect.value) || 'ALL';
            packSelect.innerHTML = '<option value="ALL">All Pack Types</option>';
            Array.from(packTypesSet).sort().forEach(pt => {
                const opt = document.createElement('option');
                opt.value = pt;
                opt.textContent = pt;
                if (pt === currentPackVal) opt.selected = true;
                packSelect.appendChild(opt);
            });

            const obtainedSelect = document.getElementById('filter-obtained');
            const currentObtainedVal = obtainedSelect.value;
            obtainedSelect.innerHTML = '<option value="ALL">All Sources</option>';
            Array.from(obtainedSet).sort().forEach(ob => {
                const opt = document.createElement('option');
                opt.value = ob;
                opt.textContent = ob;
                if (ob === currentObtainedVal) opt.selected = true;
                obtainedSelect.appendChild(opt);
            });

            updateFilteredFlavourOptions();
            loadFilteredStats();
        }

        function setFilteredViewMode(mode) {
            filteredViewMode = mode;
            filteredCurrentPage = 1;
            const btnPacks = document.getElementById('filtered-view-packs');
            const btnCards = document.getElementById('filtered-view-cards');

            if (mode === 'packs') {
                btnPacks.className = "px-2.5 py-1 rounded bg-emerald-600 text-white font-bold transition";
                btnCards.className = "px-2.5 py-1 rounded text-slate-400 hover:text-slate-200 transition";
            } else {
                btnCards.className = "px-2.5 py-1 rounded bg-emerald-600 text-white font-bold transition";
                btnPacks.className = "px-2.5 py-1 rounded text-slate-400 hover:text-slate-200 transition";
            }
            renderFilteredResultsList();
        }

        function changeFilteredPageSize() {
            const val = document.getElementById('filtered-page-size').value;
            filteredPageSize = val === 'ALL' ? 'ALL' : parseInt(val, 10);
            filteredCurrentPage = 1;
            renderFilteredResultsList();
        }

        function changeFilteredPage(delta) {
            filteredCurrentPage += delta;
            if (filteredCurrentPage < 1) filteredCurrentPage = 1;
            renderFilteredResultsList();
        }

        function renderFilteredResultsList() {
            const container = document.getElementById('filtered-results-container');
            const summaryEl = document.getElementById('filtered-results-summary');
            const pageInfoEl = document.getElementById('filtered-page-info');
            const prevBtn = document.getElementById('filtered-prev-btn');
            const nextBtn = document.getElementById('filtered-next-btn');

            const totalItems = filteredViewMode === 'packs'
                ? filteredMatchedPackGroups.length
                : filteredMatchedPulls.length;

            if (totalItems === 0) {
                summaryEl.textContent = 'Showing 0 results';
                pageInfoEl.textContent = 'Page 1 of 1';
                prevBtn.disabled = true;
                nextBtn.disabled = true;
                container.innerHTML = '<div class="text-xs text-slate-500 text-center py-6">No packs or cards match your active filter criteria.</div>';
                return;
            }

            const pageSize = filteredPageSize === 'ALL' ? totalItems : filteredPageSize;
            const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
            if (filteredCurrentPage > totalPages) filteredCurrentPage = totalPages;

            const startIdx = (filteredCurrentPage - 1) * pageSize;
            const endIdx = Math.min(totalItems, startIdx + pageSize);

            const unitLabel = filteredViewMode === 'packs' ? 'packs' : 'cards';
            summaryEl.textContent = `Showing ${startIdx + 1}–${endIdx} of ${totalItems} ${unitLabel} (${filteredMatchedPackGroups.length} packs / ${filteredMatchedPulls.length} total cards)`;
            pageInfoEl.textContent = `Page ${filteredCurrentPage} of ${totalPages}`;
            prevBtn.disabled = filteredCurrentPage <= 1;
            nextBtn.disabled = filteredCurrentPage >= totalPages;

            if (filteredViewMode === 'packs') {
                const pageGroups = filteredMatchedPackGroups.slice(startIdx, endIdx);
                container.innerHTML = pageGroups.map(group => {
                    const sample = group.pulls[0];
                    const safeGroupId = escapeJsInAttr(group.groupId);
                    const sortedCards = [...group.pulls].sort((a, b) => (a.slot_number || 0) - (b.slot_number || 0));
                    const totalPackRq = sortedCards.reduce((sum, c) => sum + (c.car_rq || 0), 0);
                    const bestCard = [...sortedCards].sort((a, b) => (b.car_rq || 0) - (a.car_rq || 0))[0];
                    const bestCfg = getRarityClass(bestCard.car_rarity);

                    const cardsHtml = sortedCards.map(pull => {
                        const cfg = getRarityClass(pull.car_rarity);
                        const safeId = escapeJsInAttr(pull.id);
                        const safeDate = escapeJsInAttr(pull.date);
                        const safeType = escapeJsInAttr(canonicalPackType(pull.pack_type));
                        const safeObtained = escapeJsInAttr(pull.obtained);
                        const safeSubtype = escapeJsInAttr(pull.pack_subtype);
                        const safeName = escapeJsInAttr(pull.car_name);
                        const safeRarity = escapeJsInAttr(pull.car_rarity);
                        const safeCarId = escapeJsInAttr(pull.car_id);

                        return `
                            <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 px-2.5 py-1.5 rounded text-xs">
                                <div class="flex items-center gap-2 min-w-0">
                                    <span class="text-[10px] font-mono text-slate-500 w-6 shrink-0">#${pull.slot_number || '-'}</span>
                                    <span class="text-slate-100 font-medium truncate" title="${escapeHtmlText(pull.car_name)}">${escapeHtmlText(pull.car_name)}</span>
                                </div>
                                <div class="flex items-center gap-2 shrink-0">
                                    <span class="font-mono font-bold ${cfg.text}">RQ ${pull.car_rq || 0}</span>
                                    <span class="px-1.5 py-0.5 rounded text-[9px] font-semibold ${cfg.badge}">${escapeHtmlText(pull.car_rarity)}</span>
                                    <button onclick="openEditModal('${safeId}', '${safeDate}', '${safeType}', '${safeObtained}', '${safeSubtype}', '${safeName}', '${safeRarity}', ${pull.car_rq || 0}, '${safeCarId}')" class="text-slate-400 hover:text-emerald-400 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 transition" title="Edit">✎</button>
                                    <button onclick="deletePull('${safeId}')" class="text-slate-500 hover:text-red-400 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 transition" title="Delete">✕</button>
                                </div>
                            </div>
                        `;
                    }).join('');

                    return `
                        <div class="bg-slate-950/70 border border-slate-800 rounded-lg p-3.5 space-y-2.5">
                            <div class="flex flex-wrap justify-between items-center gap-2 border-b border-slate-800/80 pb-2">
                                <div class="flex flex-wrap items-center gap-2 text-xs">
                                    <span class="font-mono text-slate-400">${formatDisplayDate(sample.date)}</span>
                                    <span class="text-slate-600">•</span>
                                    <span class="font-bold text-slate-100">${escapeHtmlText(canonicalPackType(sample.pack_type) || '-')}</span>
                                    <span class="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">${escapeHtmlText(sample.pack_subtype || 'Regular')}</span>
                                    <span class="px-2 py-0.5 rounded bg-slate-800/70 text-[10px] font-mono text-emerald-400">${escapeHtmlText(sample.obtained || '-')}</span>
                                </div>
                                <div class="flex items-center gap-3 text-[11px] font-mono">
                                    <span class="text-slate-400">${sortedCards.length} ${sortedCards.length === 1 ? 'card' : 'cards'}</span>
                                    <span class="text-slate-400">Total RQ: <strong class="text-slate-200">${totalPackRq}</strong></span>
                                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${bestCfg.badge}">Peak: RQ ${bestCard.car_rq || 0}</span>
                                    <button onclick="openEditPackModal('${safeGroupId}')" class="text-emerald-400 hover:text-emerald-300 px-2 py-1 rounded bg-slate-800 border border-slate-700 transition">Edit Pack</button>
                                    <button onclick="deletePack('${safeGroupId}')" class="text-red-400 hover:text-red-300 px-2 py-1 rounded bg-slate-800 border border-slate-700 transition">Delete Pack</button>
                                </div>
                            </div>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                                ${cardsHtml}
                            </div>
                        </div>
                    `;
                }).join('');
            } else {
                const pagePulls = filteredMatchedPulls.slice(startIdx, endIdx);
                container.innerHTML = `
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs text-slate-300">
                            <thead class="bg-slate-800 text-slate-400 uppercase font-mono select-none">
                                <tr>
                                    <th class="py-2.5 px-3 w-28">Date</th>
                                    <th class="py-2.5 px-3 w-32">Pack & Slot</th>
                                    <th class="py-2.5 px-3 w-28">Obtained</th>
                                    <th class="py-2.5 px-3 w-28">Flavour</th>
                                    <th class="py-2.5 px-3">Car</th>
                                    <th class="py-2.5 px-3 text-right w-16">RQ</th>
                                    <th class="py-2.5 px-3 w-28">Rarity</th>
                                    <th class="py-2.5 px-2 text-center w-12">Edit</th>
                                    <th class="py-2.5 px-2 text-center w-12">Delete</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-800">
                                ${renderTableRows(pagePulls)}
                            </tbody>
                        </table>
                    </div>
                `;
            }
        }

        async function loadFilteredStats() {
            const allData = cachedAllPulls.length > 0 ? cachedAllPulls : await fetchAllDatabasePulls();

            const selectedPackType = document.getElementById('filter-pack-type').value;
            const selectedRegular = document.getElementById('filter-regular-type').value;
            const selectedFlavour = document.getElementById('filter-flavour').value;
            const selectedObtained = document.getElementById('filter-obtained').value;
            const selectedRarity = document.getElementById('filter-rarity').value;
            const rqMinVal = document.getElementById('filter-rq-min').value.trim();
            const rqMaxVal = document.getElementById('filter-rq-max').value.trim();
            const rqMin = rqMinVal !== '' ? parseInt(rqMinVal, 10) : NaN;
            const rqMax = rqMaxVal !== '' ? parseInt(rqMaxVal, 10) : NaN;
            const dateFrom = document.getElementById('filter-date-from').value;
            const dateTo = document.getElementById('filter-date-to').value;
            const keyword = document.getElementById('filter-keyword').value.trim().toLowerCase();

            const hasCardLevelFilter = (
                selectedRarity !== 'ALL' ||
                !isNaN(rqMin) ||
                !isNaN(rqMax) ||
                keyword !== ''
            );

            const filteredPulls = allData.filter(p => {
                const pt = canonicalPackType(p.pack_type);
                if (selectedPackType !== 'ALL' && pt !== selectedPackType) return false;

                const rawSub = (p.pack_subtype || '').trim();
                const isReg = (rawSub.toLowerCase() === 'regular' || rawSub === '');
                if (selectedRegular === 'REGULAR' && !isReg) return false;
                if (selectedRegular === 'SPECIAL' && isReg) return false;

                if (selectedFlavour !== 'ALL' && rawSub !== selectedFlavour) return false;
                if (selectedObtained !== 'ALL' && (p.obtained || '').trim() !== selectedObtained) return false;
                if (selectedRarity !== 'ALL' && (p.car_rarity || '').trim() !== selectedRarity) return false;

                const rq = p.car_rq || 0;
                if (!isNaN(rqMin) && rq < rqMin) return false;
                if (!isNaN(rqMax) && rq > rqMax) return false;

                if (dateFrom && (!p.date || p.date < dateFrom)) return false;
                if (dateTo && (!p.date || p.date > dateTo)) return false;

                if (keyword) {
                    const haystack = `${p.car_name || ''} ${pt} ${p.pack_subtype || ''} ${p.obtained || ''} ${p.car_rarity || ''}`.toLowerCase();
                    if (!haystack.includes(keyword)) return false;
                }

                return true;
            });

            const sortedFilteredPulls = [...filteredPulls].sort((a, b) => {
                const dateCmp = (b.date || '').localeCompare(a.date || '');
                if (dateCmp !== 0) return dateCmp;
                const grpCmp = String(b.pack_group_id || b.id).localeCompare(String(a.pack_group_id || a.id));
                if (grpCmp !== 0) return grpCmp;
                return (a.slot_number || 0) - (b.slot_number || 0);
            });

            filteredMatchedPulls = sortedFilteredPulls;

            const packGroups = {};
            sortedFilteredPulls.forEach(pull => {
                const groupId = pull.pack_group_id || pull.id;
                if (!packGroups[groupId]) packGroups[groupId] = [];
                packGroups[groupId].push(pull);
            });

            filteredMatchedPackGroups = Object.entries(packGroups)
                .map(([groupId, pulls]) => ({ groupId, pulls }))
                .sort((a, b) => {
                    const dateCmp = (b.pulls[0].date || '').localeCompare(a.pulls[0].date || '');
                    if (dateCmp !== 0) return dateCmp;
                    return String(b.pulls[0].created_at || '').localeCompare(String(a.pulls[0].created_at || ''));
                });

            const titleParts = [];
            titleParts.push(selectedPackType === 'ALL' ? 'ALL PACKS' : selectedPackType.toUpperCase());
            if (selectedRegular === 'REGULAR') titleParts.push('REGULAR ONLY');
            if (selectedRegular === 'SPECIAL') titleParts.push('SPECIAL ONLY');
            titleParts.push(selectedFlavour === 'ALL' ? 'ALL FLAVOURS' : selectedFlavour.toUpperCase());
            if (selectedObtained !== 'ALL') titleParts.push(`VIA ${selectedObtained.toUpperCase()}`);
            if (selectedRarity !== 'ALL') titleParts.push(`${selectedRarity.toUpperCase()} ONLY`);
            if (keyword) titleParts.push(`"${keyword.toUpperCase()}"`);

            document.getElementById('filtered-banner-title').textContent = titleParts.join(' — ');

            const uniquePacks = filteredMatchedPackGroups.length;
            const totalCards = sortedFilteredPulls.length;
            const avgRq = totalCards > 0
                ? (sortedFilteredPulls.reduce((sum, p) => sum + (p.car_rq || 0), 0) / totalCards).toFixed(1)
                : '0.0';

            document.getElementById('filtered-banner-packs').textContent = `${uniquePacks} ${uniquePacks === 1 ? 'pack' : 'packs'}`;
            document.getElementById('filtered-banner-cards').textContent = `${totalCards} cards analyzed`;
            document.getElementById('filtered-banner-avg-rq').textContent = `Avg RQ: ${avgRq}`;

            const oddsNote = document.getElementById('filtered-odds-note');
            if (hasCardLevelFilter) {
                oddsNote.classList.remove('hidden');
            } else {
                oddsNote.classList.add('hidden');
            }

            const actualCounts = { "Legendary": 0, "Epic": 0, "Ultra Rare": 0, "Super Rare": 0, "Rare": 0, "Uncommon": 0, "Common": 0 };
            sortedFilteredPulls.forEach(pull => {
                const r = pull.car_rarity;
                if (actualCounts[r] !== undefined) actualCounts[r]++;
            });

            const expectedCounts = hasCardLevelFilter
                ? { "Legendary": 0, "Epic": 0, "Ultra Rare": 0, "Super Rare": 0, "Rare": 0, "Uncommon": 0, "Common": 0 }
                : computeExpectedCountsForPulls(sortedFilteredPulls);

            const rarities = ["Legendary", "Epic", "Ultra Rare", "Super Rare", "Rare", "Uncommon", "Common"];

            let globalMax = 1;
            rarities.forEach(r => {
                if (actualCounts[r] > globalMax) globalMax = actualCounts[r];
                if (!hasCardLevelFilter && (expectedCounts[r] || 0) > globalMax) globalMax = expectedCounts[r];
            });

            let barsHtml = '';
            rarities.forEach(rarity => {
                const count = actualCounts[rarity];
                const expected = expectedCounts[rarity] || 0;
                const actPctWidth = count === 0 ? 0 : Math.min(100, Math.max(2, (count / globalMax) * 100));
                const expPosPct = Math.min(100, Math.max(0, (expected / globalMax) * 100));
                const cfg = getRarityClass(rarity);

                const countLabel = hasCardLevelFilter ? `${count}` : `${count} / ${expected.toFixed(1)}`;
                const expectedMarker = hasCardLevelFilter
                    ? ''
                    : `<div class="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)] z-10" style="left: ${expPosPct}%;" title="Expected: ${expected.toFixed(1)}"></div>`;

                barsHtml += `
                    <div class="space-y-1">
                        <div class="flex justify-between text-xs">
                            <span class="font-medium ${cfg.text}">${rarity}</span>
                            <span class="font-mono font-bold text-slate-100">${countLabel}</span>
                        </div>
                        <div class="w-full bg-slate-800 rounded-full h-2.5 relative overflow-hidden">
                            <div class="h-2.5 rounded-full transition-all duration-500 absolute left-0 top-0" style="width: ${actPctWidth}%; background-color: ${cfg.hex};"></div>
                            ${expectedMarker}
                        </div>
                    </div>
                `;
            });
            document.getElementById('filtered-bars-container').innerHTML = barsHtml;

            const tbody = document.getElementById('filtered-table-body');
            if (sortedFilteredPulls.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-500">No pulls found matching selected filters</td></tr>';
                document.getElementById('filtered-top-cards-table-body').innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500">No data found</td></tr>';
                renderFilteredResultsList();
                return;
            }

            let html = '';
            rarities.forEach(rarity => {
                const actual = actualCounts[rarity];
                const actualPct = totalCards > 0 ? ((actual / totalCards) * 100).toFixed(2) : '0.00';
                const cfg = getRarityClass(rarity);

                if (hasCardLevelFilter) {
                    html += `
                        <tr class="hover:bg-slate-800/50 transition">
                            <td class="py-3 px-3 font-medium ${cfg.text}">${rarity}</td>
                            <td class="py-3 px-3 text-right font-mono">${actual}</td>
                            <td class="py-3 px-3 text-right font-mono">${actualPct}%</td>
                            <td class="py-3 px-3 text-right font-mono text-slate-500">—</td>
                            <td class="py-3 px-3 text-right font-mono text-slate-500">—</td>
                            <td class="py-3 px-3 text-right font-mono text-slate-500">—</td>
                        </tr>
                    `;
                } else {
                    const expected = expectedCounts[rarity] || 0;
                    const expectedPct = totalCards > 0 ? ((expected / totalCards) * 100).toFixed(2) : '0.00';
                    const variance = (parseFloat(actualPct) - parseFloat(expectedPct)).toFixed(2);
                    const varColor = variance >= 0 ? 'text-emerald-400' : 'text-red-400';

                    html += `
                        <tr class="hover:bg-slate-800/50 transition">
                            <td class="py-3 px-3 font-medium ${cfg.text}">${rarity}</td>
                            <td class="py-3 px-3 text-right font-mono">${actual}</td>
                            <td class="py-3 px-3 text-right font-mono">${actualPct}%</td>
                            <td class="py-3 px-3 text-right font-mono text-slate-400">${expected.toFixed(1)}</td>
                            <td class="py-3 px-3 text-right font-mono text-slate-400">${expectedPct}%</td>
                            <td class="py-3 px-3 text-right font-mono ${varColor}">${variance > 0 ? '+' : ''}${variance}%</td>
                        </tr>
                    `;
                }
            });
            tbody.innerHTML = html;

            const carCountsMap = {};
            sortedFilteredPulls.forEach(p => {
                const rawName = (p.car_name || 'Unknown').trim();
                const normalizedName = rawName.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
                const displayName = rawName.replace(/\s*\([^)]*\)/g, '').trim();

                if (!carCountsMap[normalizedName]) {
                    carCountsMap[normalizedName] = {
                        name: displayName,
                        count: 0,
                        maxRq: p.car_rq || 0,
                        rarity: p.car_rarity || 'Common'
                    };
                }
                carCountsMap[normalizedName].count++;
                if ((p.car_rq || 0) > carCountsMap[normalizedName].maxRq) {
                    carCountsMap[normalizedName].maxRq = p.car_rq || 0;
                    carCountsMap[normalizedName].rarity = p.car_rarity || 'Common';
                }
            });

            const sortedTopFilteredCars = Object.values(carCountsMap).sort((a, b) => b.count - a.count).slice(0, 10);
            const filteredTopCardsTbody = document.getElementById('filtered-top-cards-table-body');

            if (sortedTopFilteredCars.length === 0) {
                filteredTopCardsTbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500">No data found</td></tr>';
            } else {
                filteredTopCardsTbody.innerHTML = sortedTopFilteredCars.map((car, idx) => {
                    const cfg = getRarityClass(car.rarity);
                    const rankMedals = ['🥇', '🥈', '🥉'];
                    const rankDisplay = idx < 3 ? rankMedals[idx] : `#${idx + 1}`;
                    return `
                        <tr class="hover:bg-slate-800/50 transition">
                            <td class="py-2 px-2.5 text-center font-mono font-bold text-slate-300">${rankDisplay}</td>
                            <td class="py-2 px-2.5 font-medium text-slate-100 truncate max-w-[200px]" title="${escapeHtmlText(car.name)}">${escapeHtmlText(car.name)}</td>
                            <td class="py-2 px-2.5 text-right font-mono ${cfg.text}">${car.maxRq}</td>
                            <td class="py-2 px-2.5"><span class="px-1.5 py-0.5 rounded text-[9px] font-semibold ${cfg.badge}">${escapeHtmlText(car.rarity)}</span></td>
                            <td class="py-2 px-2.5 text-right font-mono font-bold text-emerald-400">${car.count}</td>
                        </tr>
                    `;
                }).join('');
            }

            renderFilteredResultsList();
        }

        async function fetchPackRowsForManagement(groupId) {
            const groupedResult = await db.from('pulls').select('*').eq('pack_group_id', groupId);
            if (groupedResult.error) throw groupedResult.error;
            if (groupedResult.data && groupedResult.data.length > 0) {
                return { rows: groupedResult.data, usesGroupId: true };
            }
            const singleResult = await db.from('pulls').select('*').eq('id', groupId);
            if (singleResult.error) throw singleResult.error;
            return { rows: singleResult.data || [], usesGroupId: false };
        }

        function togglePackEditFlavourField() {
            const regular = document.getElementById('pack-edit-regular').value === 'Yes';
            const container = document.getElementById('pack-edit-flavour-container');
            const flavourInput = document.getElementById('pack-edit-flavour');
            if (regular) {
                container.classList.add('hidden');
                flavourInput.value = '';
                flavourInput.required = false;
            } else {
                container.classList.remove('hidden');
                flavourInput.required = true;
            }
        }

        async function openEditPackModal(groupId) {
            try {
                const result = await fetchPackRowsForManagement(groupId);
                if (!result.rows.length) {
                    alert('This pack could not be found in the active database.');
                    return;
                }
                currentEditPackGroupId = groupId;
                currentEditPackUsesGroupId = result.usesGroupId;
                currentEditPackRows = result.rows;

                const sample = result.rows[0];
                const subtype = String(sample.pack_subtype || '').trim();
                const isRegular = !subtype || subtype.toLowerCase() === 'regular';
                document.getElementById('pack-edit-date').value = sample.date || '';
                document.getElementById('pack-edit-pack-type').value = canonicalPackType(sample.pack_type) || '';
                document.getElementById('pack-edit-obtained').value = sample.obtained || '';
                document.getElementById('pack-edit-regular').value = isRegular ? 'Yes' : 'No';
                document.getElementById('pack-edit-flavour').value = isRegular ? '' : subtype;
                togglePackEditFlavourField();
                document.getElementById('edit-pack-modal').classList.remove('hidden');
                packEditTypeDropdown.close();
                packEditObtainedDropdown.close();
                packEditFlavourDropdown.close();
            } catch (error) {
                alert('Could not load pack details: ' + error.message);
            }
        }

        function closeEditPackModal() {
            currentEditPackGroupId = null;
            currentEditPackUsesGroupId = false;
            currentEditPackRows = [];
            document.getElementById('edit-pack-modal').classList.add('hidden');
            packEditTypeDropdown.close();
            packEditObtainedDropdown.close();
            packEditFlavourDropdown.close();
        }

        async function refreshPullViews() {
            cachedAllPulls = [];
            await loadPulls();
            const filteredVisible = !document.getElementById('tab-content-filtered').classList.contains('hidden');
            const analyticsVisible = !document.getElementById('tab-content-analytics').classList.contains('hidden');
            const calendarVisible = !document.getElementById('tab-content-calendar').classList.contains('hidden');
            if (filteredVisible) {
                await fetchAllDatabasePulls();
                await loadFilteredStats();
            }
            if (analyticsVisible) await loadAnalyticsData();
            if (calendarVisible) await loadCalendarData();
        }

        async function saveEditedPack() {
            if (!currentEditPackGroupId) return;
            const date = document.getElementById('pack-edit-date').value;
            const packType = canonicalPackType(document.getElementById('pack-edit-pack-type').value);
            const obtained = document.getElementById('pack-edit-obtained').value.trim();
            const regular = document.getElementById('pack-edit-regular').value;
            const flavour = document.getElementById('pack-edit-flavour').value.trim();

            if (!date || !packType || !obtained) {
                alert('Please complete the date, pack type and obtained fields.');
                return;
            }
            if (regular === 'No' && !flavour) {
                alert('Please enter a collection flavour for a special pack.');
                return;
            }

            const subtype = regular === 'Yes' ? 'Regular' : flavour;
            const payload = {
                date: date,
                pack_type: packType,
                obtained: obtained,
                pack_subtype: subtype
            };

            const saveButton = document.getElementById('pack-edit-save-btn');
            saveButton.disabled = true;
            saveButton.textContent = 'Saving...';
            try {
                let updateQuery = db.from('pulls').update(payload);
                updateQuery = currentEditPackUsesGroupId
                    ? updateQuery.eq('pack_group_id', currentEditPackGroupId)
                    : updateQuery.eq('id', currentEditPackGroupId);
                const result = await updateQuery;
                if (result.error) throw result.error;

                packEditTypeDropdown.addOption(packType);
                packEditObtainedDropdown.addOption(obtained);
                if (regular === 'No') packEditFlavourDropdown.addOption(flavour);
                closeEditPackModal();
                await refreshPullViews();
            } catch (error) {
                alert('Could not update pack: ' + error.message);
            } finally {
                saveButton.disabled = false;
                saveButton.textContent = 'Save Pack Changes';
            }
        }

        async function deletePack(groupId) {
            if (!confirm('Delete this entire pack and all of its cards? This can be undone with the Undo button.')) return;
            try {
                const result = await fetchPackRowsForManagement(groupId);
                const rows = result.rows;
                if (!rows.length) {
                    alert('This pack could not be found in the active database.');
                    return;
                }
                const ids = rows.map(row => row.id);
                const deleteResult = await db.from('pulls').delete().in('id', ids);
                if (deleteResult.error) throw deleteResult.error;

                setLastAction('DELETE_PACK', rows, 'Delete Pack (' + (rows[0].pack_type || 'Pack') + ', ' + rows.length + ' cards)');
                await refreshPullViews();
            } catch (error) {
                alert('Could not delete pack: ' + error.message);
            }
        }

                function renderTableRows(rows) {
            let lastPackGroupId = null;
            let packColorToggle = false;

            const ACCENT_COLOR_A = 'border-l-4 border-orange-500';
            const ACCENT_COLOR_B = 'border-l-4 border-fuchsia-500';

            return rows.map(pull => {
                const classes = getRarityClass(pull.car_rarity);
                const cleanPackType = canonicalPackType(pull.pack_type);
                const safeId = escapeJsInAttr(pull.id);
                const safeDate = escapeJsInAttr(pull.date);
                const safeName = escapeJsInAttr(pull.car_name);
                const safeType = escapeJsInAttr(cleanPackType);
                const safeObtained = escapeJsInAttr(pull.obtained);
                const safeSubtype = escapeJsInAttr(pull.pack_subtype);
                const safeRarity = escapeJsInAttr(pull.car_rarity);
                const safeCarId = escapeJsInAttr(pull.car_id);
                const duplicateBadge = pull.duplicateStatus
                    ? '<span class="ml-2 inline-block text-[9px] font-mono px-1.5 py-0.5 rounded border ' +
                        (pull.duplicateStatus === 'NEW'
                            ? 'text-emerald-400 border-emerald-700/60'
                            : 'text-amber-300 border-amber-700/60') + '">' +
                        escapeHtmlText(pull.duplicateStatus) + '</span>'
                    : '';

                let currentBorderClass = '';
                if (pull.pack_group_id) {
                    if (pull.pack_group_id !== lastPackGroupId) {
                        packColorToggle = !packColorToggle;
                        lastPackGroupId = pull.pack_group_id;
                    }
                    currentBorderClass = packColorToggle ? ACCENT_COLOR_A : ACCENT_COLOR_B;
                } else {
                    currentBorderClass = ACCENT_COLOR_A;
                }

                const slotText = pull.slot_number ? `<span class="text-[10px] text-slate-500 font-mono"> #${pull.slot_number}</span>` : '';

                return `
                    <tr class="hover:bg-slate-800/50 transition">
                        <td class="py-2.5 px-3 whitespace-nowrap ${currentBorderClass}">${formatDisplayDate(pull.date)}</td>
                        <td class="py-2.5 px-3 whitespace-nowrap font-medium text-slate-200">
                            ${escapeHtmlText(cleanPackType || '-')}${slotText}
                        </td>
                        <td class="py-2.5 px-3 whitespace-nowrap text-slate-300">${escapeHtmlText(pull.obtained || '-')}</td>
                        <td class="py-2.5 px-3 whitespace-nowrap">${escapeHtmlText(pull.pack_subtype || '-')}</td>
                        <td class="py-2.5 px-3 font-medium text-slate-100 min-w-[160px]">
                            <span>${escapeHtmlText(pull.car_name || 'N/A')}${duplicateBadge}</span>
                        </td>
                        <td class="py-2.5 px-3 font-mono text-right pr-4 ${classes.text}">${pull.car_rq || '-'}</td>
                        <td class="py-2.5 px-3">
                            <span class="px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap inline-block ${classes.badge}">
                                ${escapeHtmlText(pull.car_rarity || '')}
                            </span>
                        </td>
                        <td class="py-2.5 px-2 text-center">
                            <button onclick="openEditModal('${safeId}', '${safeDate}', '${safeType}', '${safeObtained}', '${safeSubtype}', '${safeName}', '${safeRarity}', ${pull.car_rq || 0}, '${safeCarId}')" class="text-slate-400 hover:text-emerald-400 text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 transition">✎</button>
                        </td>
                        <td class="py-2.5 px-2 text-center">
                            <button onclick="deletePull('${safeId}')" class="text-slate-500 hover:text-red-400 font-bold px-2 py-1 text-xs rounded bg-slate-900 border border-slate-700 transition">✕</button>
                        </td>
                    </tr>
                `;
            }).join('');
        }

        function openEditModal(pullId, date, packType, obtained, packSubtype, carName, carRarity, carRq, carId) {
            currentEditPullId = pullId;
            pendingEditSelection = { id: carId, name: carName, rarity: carRarity, rq: carRq };

            document.getElementById('edit-date').value = date || '';
            document.getElementById('edit-pack-type').value = canonicalPackType(packType) || '';
            document.getElementById('edit-obtained').value = obtained || '';
            document.getElementById('edit-pack-subtype').value = packSubtype || '';

            document.getElementById('edit-car-search').value = '';
            document.getElementById('edit-car-results').innerHTML = '';
            document.getElementById('edit-car-results').classList.add('hidden');

            document.getElementById('preview-car-name').textContent = `${carName} (RQ ${carRq})`;
            const badge = document.getElementById('preview-car-badge');
            const classes = getRarityClass(carRarity);
            badge.textContent = carRarity;
            badge.className = `px-2 py-0.5 rounded text-[10px] font-semibold ${classes.badge}`;

            document.getElementById('edit-modal').classList.remove('hidden');
        }

        function closeEditModal() {
            currentEditPullId = null;
            pendingEditSelection = null;
            document.getElementById('edit-modal').classList.add('hidden');
        }

        async function searchCarsForEdit() {
            const query = document.getElementById('edit-car-search').value.trim();
            const container = document.getElementById('edit-car-results');
            editCarSearchRequestSequence++;
            const requestId = editCarSearchRequestSequence;

            if (query.length < 2) {
                editCarSuggestionState = { cars: [], selectedIndex: -1 };
                container.classList.add('hidden');
                return;
            }

            const result = await db.from('cars')
                .select('id, name, rarity, rq')
                .ilike('name', '%' + query + '%')
                .order('rq', { ascending: false })
                .limit(300);
            if (requestId !== editCarSearchRequestSequence) return;
            if (result.error) {
                container.innerHTML = '<div class="p-2 text-xs text-red-400">Car search failed: ' + escapeHtmlText(result.error.message) + '</div>';
                container.classList.remove('hidden');
                return;
            }
            const data = result.data || [];
            if (!data.length) {
                editCarSuggestionState = { cars: [], selectedIndex: -1 };
                container.innerHTML = '<div class="p-2 text-xs text-slate-500">No matching cars found</div>';
                container.classList.remove('hidden');
                return;
            }

            let counts = null;
            try {
                counts = await fetchCarPullCounts(data);
            } catch (error) {
                console.warn('Could not retrieve live duplicate counts:', error.message);
            }
            if (requestId !== editCarSearchRequestSequence) return;

            container.innerHTML = data.map((car, index) => {
                const classes = getRarityClass(car.rarity);
                const count = getCarPullCount(counts, car);
                const badge = count === null
                    ? '<span class="text-[9px] text-slate-500 border border-slate-700 rounded px-1.5 py-0.5">CHECK</span>'
                    : count === 0
                        ? '<span class="text-[9px] text-emerald-400 border border-emerald-700/60 rounded px-1.5 py-0.5">NEW</span>'
                        : '<span class="text-[9px] text-amber-300 border border-amber-700/60 rounded px-1.5 py-0.5">DUP ×' + count + '</span>';
                return '<div data-edit-car-index="' + index + '" class="dropdown-option-row p-2 cursor-pointer text-xs flex justify-between items-center gap-2 border-b border-slate-800 last:border-0 rounded">' +
                    '<span class="text-slate-100 font-medium min-w-0 truncate">' + escapeHtmlText(car.name) + '</span>' +
                    '<span class="flex items-center gap-2 shrink-0">' + badge +
                    '<span class="font-mono ' + classes.text + '">RQ ' + (car.rq || 0) + ' • ' + escapeHtmlText(car.rarity) + '</span></span></div>';
            }).join('');

            editCarSuggestionState = { cars: data, selectedIndex: 0 };
            container.querySelectorAll('[data-edit-car-index]').forEach(row => {
                const index = Number(row.dataset.editCarIndex);
                row.onmousedown = event => {
                    event.preventDefault();
                    const car = data[index];
                    selectReplacementCar(car.id, car.name, car.rarity, car.rq);
                };
            });
            updateEditCarSuggestionHighlight(0);
            container.classList.remove('hidden');
        }

        function updateEditCarSuggestionHighlight(index) {
            editCarSuggestionState.selectedIndex = index;
            const container = document.getElementById('edit-car-results');
            const rows = Array.from(container.querySelectorAll('[data-edit-car-index]'));
            rows.forEach((row, rowIndex) => {
                row.classList.toggle('dropdown-option-highlight', rowIndex === index);
                row.setAttribute('aria-selected', rowIndex === index ? 'true' : 'false');
            });
            if (rows[index]) rows[index].scrollIntoView({ block: 'nearest' });
        }

        function handleEditCarSearchKeydown(event) {
            const container = document.getElementById('edit-car-results');
            const state = editCarSuggestionState;
            if (event.key === 'Escape') {
                if (!container.classList.contains('hidden')) {
                    event.preventDefault();
                    container.classList.add('hidden');
                }
                return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
            if (container.classList.contains('hidden') || !state.cars.length) return;
            event.preventDefault();
            if (event.key === 'Enter') {
                const index = state.selectedIndex >= 0 ? state.selectedIndex : 0;
                const car = state.cars[index];
                if (car) selectReplacementCar(car.id, car.name, car.rarity, car.rq);
                return;
            }
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const next = state.selectedIndex < 0
                ? (direction > 0 ? 0 : state.cars.length - 1)
                : (state.selectedIndex + direction + state.cars.length) % state.cars.length;
            updateEditCarSuggestionHighlight(next);
        }

                function selectReplacementCar(id, name, rarity, rq) {
            pendingEditSelection = { id, name, rarity, rq };
            document.getElementById('preview-car-name').textContent = `${name} (RQ ${rq})`;

            const badge = document.getElementById('preview-car-badge');
            const classes = getRarityClass(rarity);
            badge.textContent = rarity;
            badge.className = `px-2 py-0.5 rounded text-[10px] font-semibold ${classes.badge}`;

            document.getElementById('edit-car-results').classList.add('hidden');
            editCarSuggestionState = { cars: [], selectedIndex: -1 };
            document.getElementById('confirm-edit-btn').focus();
        }

        async function saveEditedEntry() {
            if (!currentEditPullId) return;

            const updatedDate = document.getElementById('edit-date').value;
            const updatedPackType = canonicalPackType(document.getElementById('edit-pack-type').value);
            const updatedObtained = document.getElementById('edit-obtained').value.trim();
            const updatedSubtype = document.getElementById('edit-pack-subtype').value.trim();

            const updatePayload = {
                date: updatedDate,
                pack_type: updatedPackType,
                obtained: updatedObtained,
                pack_subtype: updatedSubtype
            };

            if (pendingEditSelection) {
                updatePayload.car_id = pendingEditSelection.id;
                updatePayload.car_name = pendingEditSelection.name;
                updatePayload.car_rarity = pendingEditSelection.rarity;
                updatePayload.car_rq = pendingEditSelection.rq;
            }

            const { error } = await db.from('pulls').update(updatePayload).eq('id', currentEditPullId);

            if (error) {
                alert('Error updating pull: ' + error.message);
            } else {
                cachedAllPulls = [];
                closeEditModal();
                loadPulls();
                if (!document.getElementById('tab-content-filtered').classList.contains('hidden')) {
                    await fetchAllDatabasePulls();
                    loadFilteredStats();
                }
            }
        }

        async function deletePull(id) {
            if (!confirm('Are you sure you want to delete this logged pull?')) return;

            const { data: rowData, error: fetchError } = await db.from('pulls').select('*').eq('id', id).single();

            if (fetchError || !rowData) {
                alert('Error fetching record for deletion.');
                return;
            }

            const { error } = await db.from('pulls').delete().eq('id', id);

            if (error) {
                alert('Error deleting pull: ' + error.message);
            } else {
                cachedAllPulls = [];
                setLastAction('DELETE_ROW', [rowData], `Delete (${rowData.car_name})`);
                loadPulls();
                if (!document.getElementById('tab-content-filtered').classList.contains('hidden')) {
                    await fetchAllDatabasePulls();
                    loadFilteredStats();
                }
            }
        }

        document.addEventListener('click', function(event) {
            if (!event.target.closest('[id^="slot-input-"]') && !event.target.closest('[id^="slot-suggestions-"]')) {
                document.querySelectorAll('[id^="slot-suggestions-"]').forEach(el => el.classList.add('hidden'));
            }
            if (!event.target.closest('.custom-dropdown-container')) {
                document.querySelectorAll('.custom-dropdown-list').forEach(el => el.classList.add('hidden'));
            }
        });

        packTypeDropdown = new CustomDropdown({ inputId: 'pack-type', dropdownId: 'pack-type-dropdown', storageKey: 'savedPackTypes_v2', defaultOptions: DEFAULT_PACK_TYPES, nextFocusId: 'obtained' });
        obtainedDropdown = new CustomDropdown({ inputId: 'obtained', dropdownId: 'obtained-dropdown', storageKey: 'savedObtainedOptions_v1', defaultOptions: DEFAULT_OBTAINED_OPTIONS, nextFocusId: 'regular-pack' });
        flavourDropdown = new CustomDropdown({ inputId: 'pack-subtype', dropdownId: 'pack-subtype-dropdown', storageKey: 'savedFlavours_v2', defaultOptions: DEFAULT_FLAVOUR_OPTIONS, nextFocusId: 'slot-input-0' });
        packEditTypeDropdown = new CustomDropdown({ inputId: 'pack-edit-pack-type', dropdownId: 'pack-edit-pack-type-dropdown', storageKey: 'savedPackTypes_v2', defaultOptions: DEFAULT_PACK_TYPES, nextFocusId: 'pack-edit-obtained' });
        packEditObtainedDropdown = new CustomDropdown({ inputId: 'pack-edit-obtained', dropdownId: 'pack-edit-obtained-dropdown', storageKey: 'savedObtainedOptions_v1', defaultOptions: DEFAULT_OBTAINED_OPTIONS, nextFocusId: 'pack-edit-regular' });
        packEditFlavourDropdown = new CustomDropdown({ inputId: 'pack-edit-flavour', dropdownId: 'pack-edit-flavour-dropdown', storageKey: 'savedFlavours_v2', defaultOptions: DEFAULT_FLAVOUR_OPTIONS, nextFocusId: 'pack-edit-save-btn' });

        populateCardCountOptions();
        generateCardSlots();
        toggleFlavourField();

        (async function initApp() {
            await collateCarbonFiberInDb();
            await loadPulls();
        })();
