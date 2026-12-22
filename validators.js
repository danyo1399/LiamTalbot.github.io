// Hand-rolled schema validation for timeline datasets (no external dependencies).
// Mirrors the schema previously defined with a JSON schema validator,
// including a custom 'flexible-date' format (YYYY or YYYY-MM-DD).

// Validates a flexible date value: a whole number year (0-9999) or
// a YYYY-MM-DD string that resolves to a real calendar date.
function isFlexibleDate(data) {
    // YYYY format (as number)
    if (typeof data === 'number') {
        return data >= 0 && data <= 9999;
    }
    if (typeof data === 'string') {
        // YYYY format (as string)
        if (/^\d{4}$/.test(data)) {
            const year = parseInt(data);
            return year >= 0 && year <= 9999;
        }
        // Then try YYYY-MM-DD format
        if (/^\d{4}-\d{2}-\d{2}$/.test(data)) {
            const [year, month, day] = data.split('-').map(num => parseInt(num));
            if (year < 0 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
                return false;
            }
            // Check if the date is valid (handles months with different days, leap years, etc.)
            const date = new Date(year, month - 1, day);
            return date.getFullYear() === year &&
                   date.getMonth() === month - 1 &&
                   date.getDate() === day;
        }
    }
    return false;
}

// Small assertion helpers. Each pushes a descriptive error onto `errors`.
function expectObject(value, path, errors) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        errors.push(`${path}: expected an object`);
        return false;
    }
    return true;
}

function expectType(value, type, path, errors) {
    if (typeof value !== type) {
        errors.push(`${path}: expected type ${type}, got ${typeof value}`);
        return false;
    }
    return true;
}

function expectMin(value, minimum, path, errors) {
    if (typeof value !== 'number' || value < minimum) {
        errors.push(`${path}: expected a number >= ${minimum}`);
        return false;
    }
    return true;
}

function expectAtLeastItems(value, minimum, path, errors) {
    if (!Array.isArray(value) || value.length < minimum) {
        errors.push(`${path}: expected an array with at least ${minimum} item(s)`);
        return false;
    }
    return true;
}

function expectString(value, path, errors) {
    if (typeof value !== 'string') {
        errors.push(`${path}: expected a string`);
        return false;
    }
    return true;
}

function validateSpan(span, path, errors) {
    if (!expectObject(span, path, errors)) return;

    // text (optional string)
    if ('text' in span) expectString(span.text, `${path}.text`, errors);

    // category (required string)
    if (!('category' in span)) {
        errors.push(`${path}: missing required property 'category'`);
    } else {
        expectString(span.category, `${path}.category`, errors);
    }

    // start (required: number or flexible-date string)
    if (!('start' in span)) {
        errors.push(`${path}: missing required property 'start'`);
    } else if (!(typeof span.start === 'number' || isFlexibleDate(span.start))) {
        errors.push(`${path}.start: expected a number or flexible date (YYYY or YYYY-MM-DD)`);
    }

    // end (optional: number or flexible-date string)
    if ('end' in span && span.end !== null) {
        if (!(typeof span.end === 'number' || isFlexibleDate(span.end))) {
            errors.push(`${path}.end: expected a number or flexible date (YYYY or YYYY-MM-DD)`);
        }
    }

    // priority (required number, minimum 1)
    if (!('priority' in span)) {
        errors.push(`${path}: missing required property 'priority'`);
    } else {
        expectMin(span.priority, 1, `${path}.priority`, errors);
    }
}

function validateElement(element, path, errors) {
    if (!expectObject(element, path, errors)) return;

    // text (required string)
    if (!('text' in element)) {
        errors.push(`${path}: missing required property 'text'`);
    } else {
        expectString(element.text, `${path}.text`, errors);
    }

    // position (optional number, minimum 1)
    if ('position' in element && element.position !== null) {
        expectMin(element.position, 1, `${path}.position`, errors);
    }

    // spans (required array of spans, minItems 1)
    if (!('spans' in element)) {
        errors.push(`${path}: missing required property 'spans'`);
    } else if (expectAtLeastItems(element.spans, 1, `${path}.spans`, errors)) {
        element.spans.forEach((span, i) => validateSpan(span, `${path}.spans[${i}]`, errors));
    }
}

function validateAxis(axis, path, errors) {
    if (!expectObject(axis, path, errors)) return;

    // text (required string)
    if (!('text' in axis)) {
        errors.push(`${path}: missing required property 'text'`);
    } else {
        expectString(axis.text, `${path}.text`, errors);
    }

    // scaleJump (optional number, minimum 1)
    if ('scaleJump' in axis && axis.scaleJump !== null) {
        expectMin(axis.scaleJump, 1, `${path}.scaleJump`, errors);
    }

    // scales (optional: null, 'years' or 'months')
    if ('scales' in axis && axis.scales !== null) {
        if (axis.scales !== 'years' && axis.scales !== 'months') {
            errors.push(`${path}.scales: expected 'years' or 'months'`);
        }
    }

    // elements (required array of elements, minItems 1)
    if (!('elements' in axis)) {
        errors.push(`${path}: missing required property 'elements'`);
    } else if (expectAtLeastItems(axis.elements, 1, `${path}.elements`, errors)) {
        axis.elements.forEach((element, i) => validateElement(element, `${path}.elements[${i}]`, errors));
    }
}

function validateAppearance(appearance, path, errors) {
    if (!expectObject(appearance, path, errors)) return;

    // priority (required number, minimum 1)
    if (!('priority' in appearance)) {
        errors.push(`${path}: missing required property 'priority'`);
    } else {
        expectMin(appearance.priority, 1, `${path}.priority`, errors);
    }

    // colour (required hex colour string)
    if (!('colour' in appearance)) {
        errors.push(`${path}: missing required property 'colour'`);
    } else if (!expectString(appearance.colour, `${path}.colour`, errors)) {
        // fall through to pattern check below
    }
    if ('colour' in appearance && typeof appearance.colour === 'string' && !/^#[0-9A-Fa-f]{6}$/.test(appearance.colour)) {
        errors.push(`${path}.colour: expected a hex colour like '#RRGGBB'`);
    }

    // style (required string)
    if (!('style' in appearance)) {
        errors.push(`${path}: missing required property 'style'`);
    } else {
        expectString(appearance.style, `${path}.style`, errors);
    }
}

function validateCategory(category, path, errors) {
    if (!expectObject(category, path, errors)) return;

    // category (required string)
    if (!('category' in category)) {
        errors.push(`${path}: missing required property 'category'`);
    } else {
        expectString(category.category, `${path}.category`, errors);
    }

    // appearances (required array, minItems 1)
    if (!('appearances' in category)) {
        errors.push(`${path}: missing required property 'appearances'`);
    } else if (expectAtLeastItems(category.appearances, 1, `${path}.appearances`, errors)) {
        category.appearances.forEach((appearance, i) => validateAppearance(appearance, `${path}.appearances[${i}]`, errors));
    }
}

// Function to validate a timeline dataset.
// Returns { valid: boolean, errors: string[] | null }
function validateTimelineData(data) {
    const errors = [];

    if (!expectObject(data, 'timeline', errors)) {
        return { valid: false, errors };
    }

    // text (required string)
    if (!('text' in data)) {
        errors.push('timeline: missing required property \'text\'');
    } else {
        expectString(data.text, 'timeline.text', errors);
    }

    // xAxis (required axis)
    if (!('xAxis' in data)) {
        errors.push('timeline: missing required property \'xAxis\'');
    } else {
        validateAxis(data.xAxis, 'timeline.xAxis', errors);
    }

    // yAxis (required axis)
    if (!('yAxis' in data)) {
        errors.push('timeline: missing required property \'yAxis\'');
    } else {
        validateAxis(data.yAxis, 'timeline.yAxis', errors);
    }

    // categories (required array, minItems 1)
    if (!('categories' in data)) {
        errors.push('timeline: missing required property \'categories\'');
    } else if (expectAtLeastItems(data.categories, 1, 'timeline.categories', errors)) {
        data.categories.forEach((category, i) => validateCategory(category, `timeline.categories[${i}]`, errors));
    }

    if (errors.length > 0) {
        console.error('Validation errors:', errors);
        return {
            valid: false,
            errors
        };
    }
    return {
        valid: true,
        errors: null
    };
}

// Example usage:
/*
const result = validateTimelineData(myTimelineData);
if (!result.valid) {
    console.error('Invalid timeline data:', result.errors);
} else {
    console.log('Timeline data is valid!');
}
*/