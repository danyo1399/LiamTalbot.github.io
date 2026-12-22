document.addEventListener('alpine:init', () => {
    Alpine.store('timelineSelect', {
        options: [],
        selection: null,
        async loadOptions() {
            this.options = await timelineDataSource.list();
        }
    });
});

const vm_timelineSelect = {
    open: false,

    init() {
        // Load the timeline list through the data source seam.
        Alpine.store('timelineSelect').loadOptions();
    },

    buttonText: function() {
        const selection = Alpine.store('timelineSelect').selection;
        return selection ? selection.text : 'Select...';
    },

    toggle() {
        if (this.open) return this.close();
        this.$refs.button.focus();
        this.open = true;
    },
    close(focusAfter) {
        if (!this.open) return;
        this.open = false;
        focusAfter && focusAfter.focus();
    },
    choose(opt) {
        // Update the global store (null when clearing)
        Alpine.store('timelineSelect').selection = opt || null;
        resizeCanvasAndRender();
        this.close(this.$refs.button);
    }
};