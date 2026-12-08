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

		const addListOptions = function(section) {
			let option;

			option = section.option(form.Value, 'mac', _('MAC address'));
			option.datatype = 'macaddr';
			option.rmempty = false;

			option = section.option(form.Value, 'comment', _('Comment'));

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
		o.value('blacklist', _('Blacklist - listed MAC addresses are denied'));
		o.value('whitelist', _('Whitelist - only listed MAC addresses are allowed'));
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

		o = s.option(form.Flag, 'block_icmpv6_nd', _('Filter ICMPv6 Neighbor Discovery'));
		o.description = _('Drop ICMPv6 types 133-143 from denied clients, including Router Solicitation and Neighbor Discovery.');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Flag, 'block_dhcpv6', _('Filter DHCPv6 requests'));
		o.description = _('Drop DHCPv6 requests to UDP port 547 from denied clients.');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.DummyValue, '_scope', _('Effective scope'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return _('A blocked MAC cannot obtain any RA/SLAAC IPv6 address. GUA and ULA cannot be separated by firewall because RA is multicast and Router Solicitation carries no prefix class.');
		};

		activeMode = uci.get('ipv6_ra_filter', 'global', 'mode') || 'blacklist';

		s = m.section(form.GridSection, 'blacklist');
		s.title = _('Blacklist');
		s.description = _('Listed MAC addresses are denied. This list is persisted independently from the whitelist.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'blacklist';
		};
		addListOptions(s);

		s = m.section(form.GridSection, 'whitelist');
		s.title = _('Whitelist');
		s.description = _('Only listed MAC addresses are allowed. An empty whitelist denies all matching clients.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'whitelist';
		};
		addListOptions(s);

		return m.render();
	}
});
