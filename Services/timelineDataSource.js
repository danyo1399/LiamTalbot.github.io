// Timeline data source seam.
//
// All timeline data reads and writes go through `timelineDataSource` so that
// the underlying storage can be swapped without touching view models or UI.
//
// Current implementation: in-memory JSON data sets loaded by the Data/*.js
// script files (they push onto the global `dataSets` array).
//
// To swap in a backend API later, provide an implementation of the same
// interface (all methods return promises), e.g.:
//
//   const apiDataSource = {
//       async list() { return fetch('/api/timelines').then(r => r.json()); },
//       async get(text) { return fetch(`/api/timelines/${encodeURIComponent(text)}`).then(r => r.json()); },
//       async create(timeline) { return fetch('/api/timelines', { method: 'POST', body: JSON.stringify(timeline) }).then(r => r.json()); },
//       async update(originalText, timeline) { return fetch(`/api/timelines/${encodeURIComponent(originalText)}`, { method: 'PUT', body: JSON.stringify(timeline) }).then(r => r.json()); }
//   };
//
// and change the active assignment at the bottom of this file.
//
// Interface:
//   list()                        -> Promise<timeline[]>
//   get(text)                     -> Promise<timeline | null>
//   create(timeline)              -> Promise<timeline>  (the stored timeline)
//   update(originalText, timeline)-> Promise<timeline>  (the stored timeline;
//                                                        throws if not found)

const jsonFileDataSource = {
    async list() {
        return dataSets.slice();
    },

    async get(text) {
        return dataSets.find(d => d.text === text) || null;
    },

    async create(timeline) {
        dataSets.push(timeline);
        return timeline;
    },

    async update(originalText, timeline) {
        const index = dataSets.findIndex(d => d.text === originalText);
        if (index === -1) {
            throw new Error(`Timeline not found: ${originalText}`);
        }
        dataSets[index] = timeline;
        return timeline;
    }
};

// The active data source. Swap this line to change the backend.
const timelineDataSource = jsonFileDataSource;