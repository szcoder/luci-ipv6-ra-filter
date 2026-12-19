'use strict';
'require view';
'require form';
'require uci';
'require fs';

function normalizeMac(value) {
	if (!value || typeof value !== 'string')
		return '';

	value = value.trim().toLowerCase();
	return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(value) ? value : '';
}

function normalizeList(value) {
	if (value == null)
		return [];
	if (Array.isArray(value))
		return value;
	return String(value).trim().length ? [ String(value).trim() ] : [];
}

function isLinkLocal(value) {
	return /^fe[89ab][0-9a-f]:/i.test(value || '');
}

function parseLeases(text) {
	let result = {};

	String(text || '').split(/\n/).forEach(function(line) {
		let fields = line.trim().split(/\s+/);
		if (fields.length < 4)
			return;

		let mac = normalizeMac(fields[1]);
		let name = fields[3];

		if (!mac || !name || name === '*')
			return;

		result[mac] = name;
	});

	return result;
}

function parseNeighbors(text, names) {
	let result = {};

	String(text || '').split(/\n/).forEach(function(line) {
		let fields = line.trim().split(/\s+/);
		let addr = fields[0];
		let mac = '';
		let name = '';

		if (!isLinkLocal(addr))
			return;

		for (let i = 0; i < fields.length; i++) {
			if (fields[i] === 'lladdr') {
				mac = normalizeMac(fields[i + 1]);
				break;
			}
		}

		addr = addr.toLowerCase();
		name = names[mac] || '';

		result[addr] = {
			addr: addr,
			mac: mac,
			name: name
		};
	});

	return result;
}

function addStaticNames(names) {
	uci.sections('dhcp', 'host').forEach(function(section) {
		let name = uci.get('dhcp', section, 'name') || section;
		let macs = normalizeList(uci.get('dhcp', section, 'mac'));

		macs.forEach(function(mac) {
			mac = normalizeMac(mac);
			if (mac && !names[mac])
				names[mac] = name;
		});
	});
}

function addSavedClients(devices, key) {
	normalizeList(uci.get('ipv6_ra_filter', 'global', key)).forEach(function(addr) {
		addr = String(addr).toLowerCase();
		if (!isLinkLocal(addr) || devices[addr])
			return;

		devices[addr] = {
			addr: addr,
			mac: '',
			name: ''
		};
	});
}

function deviceLabel(device) {
	let parts = [ device.addr ];

	if (device.mac)
		parts.push(device.mac);
	parts.push(device.name || _('unknown device'));

	return parts.join(' — ');
}

function sortedDevices(devices) {
	return Object.keys(devices).map(function(addr) {
		return devices[addr];
	}).sort(function(a, b) {
		let an = (a.name || '').toLowerCase();
		let bn = (b.name || '').toLowerCase();
		if (an !== bn)
			return an < bn ? -1 : 1;
		return a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : 0;
	});
}

return view.extend({
	load: function() {
		return uci.load('ipv6_ra_filter').then(function() {
			let lan = uci.get('ipv6_ra_filter', 'global', 'lan_interface') || 'br-lan';

			return Promise.all([
				uci.load('dhcp'),
				fs.exec('/sbin/ip', [ '-6', 'neigh', 'show', 'dev', lan ]).catch(function() {
					return { stdout: '' };
				}),
				fs.read('/tmp/dhcp.leases').catch(function() {
					return '';
				})
			]);
		}).then(function(results) {
			let names = parseLeases(results[2]);
			addStaticNames(names);

			let devices = parseNeighbors(results[1].stdout || '', names);
			addSavedClients(devices, 'gua_client');
			addSavedClients(devices, 'ula_client');

			this.devices = sortedDevices(devices);
			return this.devices;
		}.bind(this));
	},

	render: function() {
		let m, s, o;

		m = new form.Map('ipv6_ra_filter', _('IPv6 RA Filter'),
			_('Control which LAN clients receive GUA or ULA Router Advertisement through radvd.'));

		s = m.section(form.NamedSection, 'global', 'ipv6_ra_filter');
		s.title = _('General Settings');
		s.description = _('Two radvd instances are created: one advertises only the GUA prefix, one advertises only the ULA prefix.');

		o = s.option(form.Flag, 'enabled', _('Enable filter'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Value, 'lan_interface', _('LAN interface'));
		o.default = 'br-lan';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[A-Za-z0-9_.-]+$/.test(value))
				return _('Use a Linux interface name, for example br-lan.');
			return true;
		};

		o = s.option(form.DummyValue, '_device_count', _('Discovered clients'));
		o.cfgvalue = function() {
			return _('Discovered link-local addresses: %s').replace('%s', this.devices.length);
		}.bind(this);

		let addClientOption = function(option, title, description) {
			let field = s.option(form.MultiValue, option, title);
			field.description = description;
			field.rmempty = true;
			field.optional = true;

			this.devices.forEach(function(device) {
				field.value(device.addr, deviceLabel(device));
			});
		}.bind(this);

		addClientOption('gua_client', _('Clients receiving GUA RA'),
			_('Selected link-local addresses are added to the GUA radvd instance clients list.'));

		addClientOption('ula_client', _('Clients receiving ULA RA'),
			_('Selected link-local addresses are added to the ULA radvd instance clients list.'));

		o = s.option(form.DummyValue, '_scope', _('Effective scope'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return _('radvd sends unicast RA only to selected clients. The GUA instance advertises only the GUA prefix and the ULA instance advertises only the ULA prefix.');
		};

		return m.render();
	}
});
