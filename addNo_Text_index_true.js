(function () {

    // ============================================================
    // CONFIGURATION
    // ============================================================

    var DRY_RUN = true;

    var ATTRIBUTE_NAME = 'no_text_index';
    var ATTRIBUTE_VALUE = 'true';

    var PREFIX = '[DICTIONARY_ATTRIBUTE_MANAGER] ';

    // Add or remove tables and fields here.
    // sys_user intentionally excluded.

    var TARGETS = {

        'cmdb_ci_endpoint_block': [
            'discovery_source',
            'attestation_status',
            'object_id',
            'cost_cc',
            'name',
            'fault_count'
        ],

        'cmdb_ci_cmp_resource': [
            'short_description',
            'discovery_source',
            'state',
            'resource_type',
            'object_id',
            'cost_cc',
            'name'
        ],

        'cmdb_ci_endpoint_vnic': [
            'discovery_source',
            'attestation_status',
            'object_id',
            'cost_cc',
            'name',
            'fault_count'
        ],

        'cmdb_ci_vm_instance': [
            'guest_os_fullname',
            'memory',
            'disks',
            'vm_inst_id',
            'state',
            'attestation_status',
            'cpus',
            'object_id',
            'cost_cc',
            'disks_size',
            'fault_count'
        ]
    };

    // ============================================================
    // COUNTERS
    // ============================================================

    var checked = 0;
    var planned = 0;
    var updated = 0;
    var created = 0;
    var skipped = 0;
    var failed = 0;

    // ============================================================
    // LOGGING
    // ============================================================

    function log(message) {
        gs.info(PREFIX + message);
    }

    function error(message) {
        gs.error(PREFIX + message);
    }

    // ============================================================
    // ATTRIBUTE HELPERS
    // ============================================================

    function hasAttribute(attributes) {

        var parts = (attributes || '').split(',');
        var expected = ATTRIBUTE_NAME + '=' + ATTRIBUTE_VALUE;

        for (var i = 0; i < parts.length; i++) {

            if (parts[i].trim() === expected) {
                return true;
            }
        }

        return false;
    }

    function mergeAttributes() {

        var values = {};
        var order = [];

        for (var a = 0; a < arguments.length; a++) {

            var parts = (arguments[a] || '').split(',');

            for (var i = 0; i < parts.length; i++) {

                var item = parts[i].trim();

                if (!item) {
                    continue;
                }

                var key = item.split('=')[0].trim();

                if (!Object.prototype.hasOwnProperty.call(values, key)) {
                    order.push(key);
                }

                values[key] = item;
            }
        }

        if (!Object.prototype.hasOwnProperty.call(
                values, ATTRIBUTE_NAME)) {

            order.push(ATTRIBUTE_NAME);
        }

        values[ATTRIBUTE_NAME] =
            ATTRIBUTE_NAME + '=' + ATTRIBUTE_VALUE;

        var result = [];

        for (var j = 0; j < order.length; j++) {
            result.push(values[order[j]]);
        }

        return result.join(',');
    }

    // ============================================================
    // TABLE HIERARCHY
    // ============================================================

    function getHierarchy(tableName) {

        var hierarchy = [];
        var visited = {};
        var current = tableName;

        while (current) {

            if (visited[current]) {
                throw new Error(
                    'Circular table hierarchy: ' + current
                );
            }

            visited[current] = true;

            var table = new GlideRecord('sys_db_object');

            table.addQuery('name', current);
            table.query();

            if (!table.next()) {
                throw new Error(
                    'Table not found: ' + current
                );
            }

            var parentId = table.getValue('super_class');

            hierarchy.push(current);

            if (!parentId) {
                break;
            }

            var parent = new GlideRecord('sys_db_object');

            if (!parent.get(parentId)) {
                throw new Error(
                    'Parent table not found: ' + parentId
                );
            }

            current = parent.getValue('name');
        }

        return hierarchy;
    }

    // ============================================================
    // FIND DEFINING DICTIONARY RECORD
    // ============================================================

    function getFieldInfo(tableName, fieldName, hierarchy) {

        var localDefinition = null;
        var inheritedDefinition = null;

        for (var i = 0; i < hierarchy.length; i++) {

            var dict = new GlideRecord('sys_dictionary');

            dict.addQuery('name', hierarchy[i]);
            dict.addQuery('element', fieldName);
            dict.query();

            if (dict.next()) {

                var definition = {
                    table: hierarchy[i],
                    sys_id: dict.getUniqueValue(),
                    attributes: dict.getValue('attributes') || ''
                };

                if (dict.next()) {
                    throw new Error(
                        'Multiple dictionary definitions: ' +
                        hierarchy[i] + '.' + fieldName
                    );
                }

                if (i === 0) {
                    localDefinition = definition;
                } else {
                    // Keep the highest ancestor defining the field.
                    inheritedDefinition = definition;
                }
            }
        }

        if (localDefinition) {

            return {
                inherited: false,
                target: localDefinition
            };
        }

        if (inheritedDefinition) {

            return {
                inherited: true,
                base: inheritedDefinition
            };
        }

        throw new Error(
            'Dictionary definition not found: ' +
            tableName + '.' + fieldName
        );
    }

    // ============================================================
    // DIRECT DICTIONARY UPDATE
    // ============================================================

    function updateDictionary(tableName, fieldName, info) {

        var dict = new GlideRecord('sys_dictionary');

        if (!dict.get(info.target.sys_id)) {
            throw new Error('Dictionary record not found.');
        }

        if (
            dict.getValue('name') !== tableName ||
            dict.getValue('element') !== fieldName
        ) {
            throw new Error('Dictionary identity mismatch.');
        }

        var original = dict.getValue('attributes') || '';

        if (hasAttribute(original)) {

            log('ALREADY CONFIGURED: ' +
                tableName + '.' + fieldName);

            skipped++;
            return;
        }

        var proposed = mergeAttributes(original);

        log('DIRECT DICTIONARY UPDATE: ' +
            tableName + '.' + fieldName);

        log('  Original: ' + (original || '(none)'));
        log('  Proposed: ' + proposed);

        if (DRY_RUN) {
            planned++;
            return;
        }

        if (!dict.canWrite()) {
            throw new Error(
                'Dictionary record is not writable.'
            );
        }

        dict.setValue('attributes', proposed);

        var result = dict.update();

        if (!result) {
            throw new Error(
                'Dictionary update failed: ' +
                dict.getLastErrorMessage()
            );
        }

        var verify = new GlideRecord('sys_dictionary');

        if (!verify.get(info.target.sys_id)) {
            throw new Error('Cannot reload dictionary record.');
        }

        if (verify.getValue('attributes') !== proposed) {
            throw new Error(
                'Dictionary attributes did not persist.'
            );
        }

        log('SUCCESS: Direct dictionary update verified.');

        updated++;
    }

    // ============================================================
    // DICTIONARY OVERRIDE
    // ============================================================

    function updateOverride(tableName, fieldName, info) {

        var baseTable = info.base.table;

        // CRITICAL:
        // sys_dictionary_override.base_table is a TABLE NAME field.
        // Store the parent table name, NEVER a sys_id.

        var override = new GlideRecord('sys_dictionary_override');

        override.addQuery('name', tableName);
        override.addQuery('element', fieldName);
        override.query();

        var existingId = '';
        var existingAttributes = '';
        var existingEnabled = false;

        if (override.next()) {

            existingId = override.getUniqueValue();

            existingAttributes =
                override.getValue('attributes') || '';

            var enabledValue =
                override.getValue('attributes_override');

            existingEnabled =
                enabledValue === '1' ||
                enabledValue === 'true';

            if (override.next()) {
                throw new Error(
                    'Multiple overrides found for ' +
                    tableName + '.' + fieldName
                );
            }
        }

        var proposed = mergeAttributes(
            info.base.attributes,
            existingAttributes
        );

        if (
            existingId &&
            existingEnabled &&
            hasAttribute(existingAttributes)
        ) {

            // Also verify base_table is correct.
            var check = new GlideRecord('sys_dictionary_override');

            if (check.get(existingId) &&
                check.getValue('base_table') === baseTable) {

                log('ALREADY CONFIGURED: ' +
                    tableName + '.' + fieldName);

                skipped++;
                return;
            }
        }

        log('DICTIONARY OVERRIDE: ' +
            tableName + '.' + fieldName);

        log('  Base table: ' + baseTable);
        log('  Proposed attributes: ' + proposed);

        if (DRY_RUN) {

            log(existingId ?
                '  Would update existing override.' :
                '  Would create new override.');

            planned++;
            return;
        }

        var result;

        if (existingId) {

            var edit = new GlideRecord('sys_dictionary_override');

            if (!edit.get(existingId)) {
                throw new Error(
                    'Existing override not found.'
                );
            }

            if (!edit.canWrite()) {
                throw new Error(
                    'Existing override is not writable.'
                );
            }

            edit.setValue('base_table', baseTable);
            edit.setValue('attributes', proposed);
            edit.setValue('attributes_override', true);

            result = edit.update();

        } else {

            var create = new GlideRecord('sys_dictionary_override');

            create.initialize();

            create.setValue('name', tableName);
            create.setValue('element', fieldName);

            // CORRECT VALUE: Parent table name.
            create.setValue('base_table', baseTable);

            create.setValue('attributes_override', true);
            create.setValue('attributes', proposed);

            result = create.insert();
        }

        if (!result) {
            throw new Error(
                'Override write failed.'
            );
        }

        // ========================================================
        // VERIFY SAVED RECORD
        // ========================================================

        var verify = new GlideRecord('sys_dictionary_override');

        if (!verify.get(result)) {
            throw new Error(
                'Cannot reload saved override.'
            );
        }

        if (verify.getValue('name') !== tableName) {
            throw new Error('Override table mismatch.');
        }

        if (verify.getValue('element') !== fieldName) {
            throw new Error('Override field mismatch.');
        }

        if (verify.getValue('base_table') !== baseTable) {
            throw new Error(
                'Incorrect base_table value. Expected: ' +
                baseTable + ' | Actual: ' +
                verify.getValue('base_table')
            );
        }

        var savedEnabled =
            verify.getValue('attributes_override');

        if (
            savedEnabled !== '1' &&
            savedEnabled !== 'true'
        ) {
            throw new Error(
                'Attribute override flag is disabled.'
            );
        }

        if (verify.getValue('attributes') !== proposed) {
            throw new Error(
                'Override attributes did not persist.'
            );
        }

        log('SUCCESS: Override verified.');
        log('  Base table: ' + baseTable);
        log('  Override sys_id: ' + verify.getUniqueValue());

        if (existingId) {
            updated++;
        } else {
            created++;
        }
    }

    // ============================================================
    // MAIN
    // ============================================================

    log('================================================');
    log('DICTIONARY ATTRIBUTE MANAGER');
    log('Mode: ' + (DRY_RUN ? 'DRY RUN' : 'EXECUTE'));
    log('Attribute: ' + ATTRIBUTE_NAME + '=' + ATTRIBUTE_VALUE);
    log('================================================');

    for (var tableName in TARGETS) {

        if (!TARGETS.hasOwnProperty(tableName)) {
            continue;
        }

        var fields = TARGETS[tableName];
        var hierarchy;

        try {

            hierarchy = getHierarchy(tableName);

            log('TABLE: ' + tableName);
            log('Hierarchy: ' + hierarchy.join(' > '));

        } catch (ex) {

            error('TABLE ERROR: ' +
                tableName + ' | ' + ex.message);

            failed += fields.length;
            checked += fields.length;
            continue;
        }

        for (var i = 0; i < fields.length; i++) {

            var fieldName = fields[i];

            checked++;

            try {

                var info = getFieldInfo(
                    tableName,
                    fieldName,
                    hierarchy
                );

                if (info.inherited) {

                    updateOverride(
                        tableName,
                        fieldName,
                        info
                    );

                } else {

                    updateDictionary(
                        tableName,
                        fieldName,
                        info
                    );
                }

            } catch (ex) {

                failed++;

                error(
                    'FAILED: ' +
                    tableName + '.' + fieldName +
                    ' | ' + ex.message
                );
            }
        }
    }

    // ============================================================
    // SUMMARY
    // ============================================================

    log('================================================');
    log('FINAL SUMMARY');
    log('================================================');

    log('Mode: ' + (DRY_RUN ? 'DRY RUN' : 'EXECUTE'));
    log('Fields checked: ' + checked);
    log('Planned changes: ' + planned);
    log('Overrides created: ' + created);
    log('Records updated: ' + updated);
    log('Already configured: ' + skipped);
    log('Failed: ' + failed);

    log('================================================');
    log('COMPLETE');
    log('================================================');

})();
