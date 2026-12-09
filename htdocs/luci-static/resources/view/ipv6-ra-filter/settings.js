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

		const addListOptions = function(section, defaultBlockAll) {
			let option;

			option = section.option(form.Value, 'mac', _('MAC address'));
			option.datatype = 'macaddr';
			option.rmempty = false;

			option = section.option(form.Value, 'comment', _('Comment'));

			option = section.option(form.Flag, 'block_ipv6', _('Block all IPv6'));
			option.description = _('Drop all IPv6 traffic for this MAC address.');
			option.default = defaultBlockAll;
			option.rmempty = false;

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

		o = s.option(form.DummyValue, '_scope', _('Effective scope'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return _('Each MAC entry can block all IPv6, ICMPv6 ND, DHCPv6, or any combination. Multicast RA is suppressed when full IPv6 or ICMPv6 blocking is active; allowed clients obtain IPv6 through solicited unicast RA.');
		};

		activeMode = uci.get('ipv6_ra_filter', 'global', 'mode') || 'blacklist';

		s = m.section(form.GridSection, 'blacklist');
		s.title = _('Blacklist');
		s.description = _('Listed MAC addresses are filtered according to the per-entry options. This list is persisted independently from the whitelist.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'blacklist';
		};
		addListOptions(s, '1');

		s = m.section(form.GridSection, 'whitelist');
		s.title = _('Whitelist');
		s.description = _('Only listed MAC addresses are allowed. Per-entry options still block selected IPv6 categories for a listed MAC. An empty whitelist denies all IPv6.');
		s.anonymous = true;
		s.addremove = true;
		s.addbtntitle = _('Add MAC address');
		s.sortable = true;
		s.filter = function() {
			return activeMode === 'whitelist';
		};
		addListOptions(s, '0');

		return m.render();
	}
});
