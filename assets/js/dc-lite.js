/*
 * dc-lite.js — runtime mínimo para las páginas exportadas de SARISA.
 * Soporta lo que usan las plantillas: atributos {{clave}}, eventos on*="{{fn}}",
 * <sc-if value="{{clave}}"> y la clase Component (state, setState, renderVals,
 * componentDidMount / componentDidUpdate).
 */
(function () {
  'use strict';
  var inst = null, vals = {}, attrBinds = [], ifGroups = [], queued = false, mounted = false;
  var FULL = /^\s*\{\{\s*([\w.$]+)\s*\}\}\s*$/;

  function get(path) {
    var o = vals, parts = path.split('.');
    for (var i = 0; i < parts.length; i++) { if (o == null) return undefined; o = o[parts[i]]; }
    return o;
  }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (patch) {
    if (typeof patch === 'function') patch = patch(this.state, this.props);
    this.state = Object.assign({}, this.state, patch || {});
    schedule();
  };
  DCLogic.prototype.forceUpdate = function () { schedule(); };
  window.DCLogic = DCLogic;

  function schedule() {
    if (!mounted || queued) return;
    queued = true;
    Promise.resolve().then(function () { queued = false; update(); });
  }

  function compile(root) {
    // 1) <sc-if>: de adentro hacia afuera, se reemplaza por un ancla + sus nodos.
    var ifs = Array.prototype.slice.call(root.querySelectorAll('sc-if')).reverse();
    ifs.forEach(function (el) {
      var m = FULL.exec(el.getAttribute('value') || '');
      var anchor = document.createComment('sc-if');
      var nodes = Array.prototype.slice.call(el.childNodes);
      el.parentNode.insertBefore(anchor, el);
      nodes.forEach(function (n) { el.parentNode.insertBefore(n, el); });
      el.parentNode.removeChild(el);
      ifGroups.push({ key: m ? m[1] : null, anchor: anchor, nodes: nodes, shown: true });
    });
    ifGroups.reverse(); // orden de documento

    // 2) Atributos y eventos.
    var all = root.querySelectorAll('*');
    Array.prototype.forEach.call(all, function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        var m = FULL.exec(a.value);
        if (a.name === 'hint-placeholder-val') { el.removeAttribute(a.name); return; }
        if (!m) return;
        var key = m[1];
        el.removeAttribute(a.name);
        if (/^on[a-z]/.test(a.name)) {
          var ev = a.name.slice(2);
          if (ev === 'doubleclick') ev = 'dblclick';
          el.addEventListener(ev, function (e) {
            var fn = get(key);
            if (typeof fn === 'function') return fn.call(inst, e);
          });
        } else {
          attrBinds.push({ el: el, name: a.name, key: key, last: undefined });
        }
      });
    });
  }

  function applyAttrs() {
    attrBinds.forEach(function (b) {
      var v = get(b.key);
      if (v === b.last) return;
      b.last = v;
      if (v === undefined || v === null || v === false) b.el.removeAttribute(b.name);
      else b.el.setAttribute(b.name, v === true ? '' : String(v));
    });
  }

  function applyIfs() {
    // Dos pasadas para grupos anidados.
    for (var pass = 0; pass < 2; pass++) {
      ifGroups.forEach(function (g) {
        var want = g.key ? !!get(g.key) : false;
        var parent = g.anchor.parentNode;
        if (want && !g.shown) {
          if (!parent) return;
          var ref = g.anchor.nextSibling;
          g.nodes.forEach(function (n) { parent.insertBefore(n, ref); });
          g.shown = true;
        } else if (!want && g.shown) {
          g.nodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
          g.shown = false;
        }
      });
    }
  }

  function render() {
    vals = (inst.renderVals && inst.renderVals()) || {};
    applyAttrs();
    applyIfs();
  }

  function update() {
    render();
    if (inst.componentDidUpdate) inst.componentDidUpdate();
  }

  window.DC = {
    mount: function (Component, props) {
      var start = function () {
        var tpl = document.getElementById('dc-tpl');
        var frag = tpl.content.cloneNode(true);
        compile(frag);
        inst = new Component(props || {});
        if (!inst.state) inst.state = {};
        render();
        tpl.parentNode.replaceChild(frag, tpl);
        mounted = true;
        if (inst.componentDidMount) inst.componentDidMount();
        window.addEventListener('pagehide', function () { if (inst.componentWillUnmount) inst.componentWillUnmount(); });
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
      else start();
    }
  };
})();
