'use strict';
'require view';
'require form';
'require uci';

return view.extend({
	load: function() {
		return uci.load('ipv6_ra_filter');
	},

	render: function() {
		let m, s, o, activeMode;

		const addListOptions = function(section, mode) {
			let option;

			option = section.option(form.Value, 'mac', _('MAC address'));
			option.datatype = 'macaddr';
			option.rmempty = false;

			option = section.option(form.Value, 'comment', _('Comment'));

			if (mode === 'blacklist') {
				option = section.option(form.Flag, 'block_ipv6', _('Block all IPv6'));
				option.description = _('Drop all IPv6 traffic for this MAC address.');
				option.default = '1';
				option.rmempty = false;
			}

			option = section.option(form.Flag, 'block_icmpv6', _('Block ICMPv6 ND'));
			option.description = _('Drop ICMPv6 types 133-143 for this MAC address.');
			option.default = '0';
			option.rmempty = false;

			option = section.option(form.Flag, 'block_dhcpv6', _('Block DHCPv6'));
			option.description = _('Drop DHCPv6 requests to UDP port 547 for this MAC address.');
			option.default = '0';
			option.rmempty = false;

			option = section.option(form.Flag, 'disabled', _('Disabled'));
			option.default = '0';
			option.rmempty = false;
		};

		m = new form.Map('ipv6_ra_filter', _('IPv6 RA Filter'),
			_('Control which LAN clients may complete IPv6 address configuration through Router Advertisement.'));

		s = m.section(form.NamedSection, 'global', 'ipv6_ra_filter');
		s.title = _('General Settings');
		s.description = _('Rules are generated for fw4 and applied in the raw_prerouting chain before other custom rules.');

		o = s.option(form.Flag, 'enabled', _('Enable filter'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'mode', _('Policy mode'));
		o.value('blacklist', _('Blacklist - listed MAC addresses are filtered, others pass'));
		o.value('whitelist', _('Whitelist - listed MAC addresses are allowed, others are denied'));
		o.default = 'blacklist';
		o.rmempty = false;

		o = s.option(form.Value, 'lan_interface', _('LAN interface'));
		o.default = 'br-lan';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[A-Za-z0-9_.-]+$/.test(value))
				return _('Use a Linux interface name, for example br-lan.');
			return true;
		};

		o = s.option(form.DummyValue, '_scope', _('Effective scope'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return _('Blacklist: unlisted MACs pass all IPv6; listed MACs are filtered by their Block options. Whitelist: unlisted MACs are denied; listed MACs pass except for their Block options. Multicast RA is always suppressed in whitelist mode, and in blacklist mode only when any Block ICMPv6 ND is active.');
		};

		activeMode = uci.get('ipv6_ra_filter', 'global', 'mode') || 'blacklist';

		s = m.section(form.GridSection, 'blacklist');
		s.title = _('Blacklist');
		s.description = _('Unlisted MAC addresses pass all IPv6. Listed MAC addresses are filtered according to their Block options.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'blacklist';
		};
		addListOptions(s, 'blacklist');

		s = m.section(form.GridSection, 'whitelist');
		s.title = _('Whitelist');
		s.description = _('Unlisted MAC addresses are denied. Listed MAC addresses pass all IPv6 except categories selected in their Block options.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'whitelist';
		};
		addListOptions(s, 'whitelist');

		return m.render();
	}
});
