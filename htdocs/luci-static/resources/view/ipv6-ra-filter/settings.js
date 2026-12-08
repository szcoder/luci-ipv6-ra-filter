'use strict';
'require view';
'require form';
'require uci';

return view.extend({
	load: function() {
		return uci.load('ipv6_ra_filter');
	},

	render: function() {
		let m, s, o;

		m = new form.Map('ipv6_ra_filter', _('IPv6 RA Filter'),
			_('Control which LAN clients may complete IPv6 address configuration through Router Advertisement.'));

		s = m.section(form.NamedSection, 'global', 'ipv6_ra_filter');
		s.title = _('General Settings');
		s.description = _('Rules are generated for fw4 and applied in the mangle_prerouting chain.');

		o = s.option(form.Flag, 'enabled', _('Enable filter'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Flag, 'whitelist_mode', _('Whitelist mode'));
		o.description = _('Off = blacklist: listed MAC addresses are blocked. On = whitelist: only listed MAC addresses are allowed.');
		o.default = '0';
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

		o = s.option(form.Flag, 'block_gua', _('Filter GUA traffic'));
		o.description = _('Drop IPv6 traffic using global unicast addresses (2000::/3) from denied clients.');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Flag, 'block_ula', _('Filter ULA traffic'));
		o.description = _('Drop IPv6 traffic using unique local addresses (fc00::/7) from denied clients.');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.DummyValue, '_scope', _('Effective scope'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return _('ICMPv6 ND and DHCPv6 filters control address acquisition. GUA/ULA filters control traffic using those address ranges and cannot strip a single prefix option from multicast RA for one client.');
		};

		s = m.section(form.GridSection, 'device');
		s.title = _('MAC Address List');
		s.description = _('In blacklist mode denied clients are listed here. In whitelist mode allowed clients are listed here.');
		s.anonymous = true;
		s.addable = true;
		s.sortable = true;

		o = s.option(form.Value, 'mac', _('MAC address'));
		o.datatype = 'macaddr';
		o.rmempty = false;

		o = s.option(form.Value, 'comment', _('Comment'));

		o = s.option(form.Flag, 'disabled', _('Disabled'));
		o.default = '0';
		o.rmempty = false;

		return m.render();
	}
});
