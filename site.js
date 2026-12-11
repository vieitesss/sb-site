(function () {
  "use strict";

  var reduced =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)");
  var overlay = null;
  var opener = null;
  var shownFor = null;
  var notes = null;
  var indexPromise = null;

  function behavior() {
    return reduced && reduced.matches ? "auto" : "smooth";
  }

  function scrollBy(distance) {
    window.scrollBy({ top: distance, behavior: behavior() });
  }

  function scrollTo(top) {
    window.scrollTo({ top: top, behavior: behavior() });
  }

  function isTyping(target) {
    return (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    );
  }

  function overlayElements() {
    return Array.prototype.slice.call(document.querySelectorAll("[data-overlay]"));
  }

  function openOverlay(name) {
    var element = document.querySelector('[data-overlay="' + name + '"]');
    if (!element) return;
    stopPageSearch(false);
    hidePreview();
    opener = document.activeElement;
    overlayElements().forEach(function (item) {
      item.hidden = item !== element;
    });
    overlay = element;
    var input = element.querySelector("input");
    if (input) {
      input.focus();
      input.select();
    }
  }

  function closeOverlay() {
    if (!overlay) return;
    overlayElements().forEach(function (item) {
      item.hidden = true;
    });
    overlay = null;
    hidePreview();
    if (opener && typeof opener.focus === "function") {
      opener.focus({ preventScroll: true });
    }
  }

  /* Search */

  function loadIndex() {
    if (!indexPromise) {
      indexPromise = window
        .fetch("/search.json", { credentials: "same-origin" })
        .then(function (response) {
          if (!response.ok) {
            throw new Error("search index: " + response.status);
          }
          return response.json();
        })
        .then(function (data) {
          notes = data;
          return data;
        })
        .catch(function (error) {
          indexPromise = null;
          throw error;
        });
    }
    return indexPromise;
  }

  function searchInput() {
    return document.querySelector("[data-search-input]");
  }

  function selectedLink() {
    return document.querySelector(
      '[data-search-results] a[aria-selected="true"]'
    );
  }

  function select(next) {
    var links = Array.prototype.slice.call(
      document.querySelectorAll("[data-search-results] a")
    );
    if (!links.length) return;
    var current = links.indexOf(selectedLink());
    var index = Math.max(0, Math.min(links.length - 1, next));
    links.forEach(function (link, position) {
      link.setAttribute("aria-selected", position === index ? "true" : "false");
    });
    if (current === index) {
      return;
    }
    links[index].scrollIntoView({ block: "nearest" });
  }

  function titleNode(title, query) {
    var span = document.createElement("span");
    var needle = query.trim().toLowerCase();
    var at = needle ? title.toLowerCase().indexOf(needle) : -1;
    if (at === -1) {
      span.textContent = title;
      return span;
    }
    span.appendChild(document.createTextNode(title.slice(0, at)));
    var hit = document.createElement("b");
    hit.textContent = title.slice(at, at + needle.length);
    span.appendChild(hit);
    span.appendChild(document.createTextNode(title.slice(at + needle.length)));
    return span;
  }

  function queryTerms(query) {
    return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  }

  function resultItem(note, query) {
    var item = document.createElement("li");
    var link = document.createElement("a");
    link.href = note.url;
    link.setAttribute("data-nav", "1");
    link.setAttribute("aria-selected", "false");
    link.appendChild(titleNode(note.title, query));
    var tags = document.createElement("span");
    tags.className = "result-tags";
    tags.textContent = note.tags.join(" ");
    link.appendChild(tags);
    item.appendChild(link);
    return item;
  }

  function showResults(query) {
    var list = document.querySelector("[data-search-results]");
    var empty = document.querySelector("[data-search-empty]");
    if (!list || !empty) return;
    var terms = queryTerms(query);
    var matched = (notes || []).filter(function (note) {
      if (!terms.length) return true;
      var haystack = (note.title + " " + note.tags.join(" ")).toLowerCase();
      return terms.every(function (term) {
        return haystack.indexOf(term) !== -1;
      });
    });
    /* Every result is built off the live DOM and appended in one go, so a
       keystroke lays the list out once instead of once per result. */
    var items = document.createDocumentFragment();
    matched.forEach(function (note) {
      items.appendChild(resultItem(note, query));
    });
    list.textContent = "";
    list.appendChild(items);
    empty.hidden = matched.length !== 0;
    select(0);
  }

  function openSearch() {
    openOverlay("search");
    var input = searchInput();
    if (input) input.value = "";
    loadIndex()
      .then(function () {
        showResults("");
      })
      .catch(function (error) {
        if (window.console) console.error(error);
      });
  }

  function searchOnKey(event) {
    var key = event.key;
    var extra = event.altKey || event.metaKey || event.shiftKey;
    var plain = !extra && !event.ctrlKey;
    var ctrlOnly = event.ctrlKey && !extra;
    if ((plain && key === "ArrowDown") || (ctrlOnly && key === "n")) {
      event.preventDefault();
      var links = document.querySelectorAll("[data-search-results] a");
      var current = Array.prototype.indexOf.call(links, selectedLink());
      select(current + 1);
    } else if ((plain && key === "ArrowUp") || (ctrlOnly && key === "p")) {
      event.preventDefault();
      var all = document.querySelectorAll("[data-search-results] a");
      var from = Array.prototype.indexOf.call(all, selectedLink());
      select(from - 1);
    } else if (plain && key === "Enter") {
      event.preventDefault();
      var chosen = selectedLink();
      if (chosen) window.location.assign(chosen.href);
    }
  }

  function searchOnInput(event) {
    showResults(event.target.value);
  }

  /* One delegated listener for the whole list instead of one per result.
     mouseover bubbles and mouseenter does not, so a move within the hovered
     link is dropped by hand. */
  function searchOnHover(event) {
    var link = event.target.closest && event.target.closest("a");
    if (!link) return;
    if (event.relatedTarget && link.contains(event.relatedTarget)) return;
    var index = Array.prototype.indexOf.call(
      event.currentTarget.children,
      link.parentElement
    );
    if (index === -1) return;
    select(index);
  }

  /* Hover preview */

  function hidePreview() {
    var box = document.querySelector("[data-preview]");
    if (box) box.hidden = true;
    shownFor = null;
  }

  /* Scroll and resize fire constantly, and there is nothing to hide unless a
     preview is up. */
  function hideShownPreview() {
    if (shownFor) hidePreview();
  }

  function positionPreview(link) {
    var box = document.querySelector("[data-preview]");
    if (!box) return;
    var rect = link.getBoundingClientRect();
    var size = box.getBoundingClientRect();
    var left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - size.width - 12)
    );
    var top = rect.bottom + 8;
    if (top + size.height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - size.height - 8);
    }
    box.style.left = left + "px";
    box.style.top = top + "px";
  }

  function showPreview(link) {
    var slug = link.getAttribute("data-note");
    if (!slug || shownFor === link) return;
    shownFor = link;
    loadIndex()
      .then(function (data) {
        if (shownFor !== link) return;
        var note = data.filter(function (item) {
          return item.slug === slug;
        })[0];
        if (!note) return;
        var box = document.querySelector("[data-preview]");
        if (!box) return;
        box.textContent = "";
        var meta = document.createElement("p");
        meta.className = "preview-meta";
        meta.textContent = "updated " + note.date;
        var title = document.createElement("p");
        title.className = "preview-title";
        title.textContent = note.title;
        var text = document.createElement("p");
        text.className = "preview-text";
        text.textContent = note.preview;
        box.appendChild(meta);
        box.appendChild(title);
        box.appendChild(text);
        box.hidden = false;
        shownFor = link;
        positionPreview(link);
      })
      .catch(function (error) {
        if (shownFor === link) shownFor = null;
        if (window.console) console.error(error);
      });
  }

  function noteLink(target) {
    if (!target || typeof target.closest !== "function") return null;
    return target.closest("a[data-note]");
  }

  /* Reads only: the text nodes under `root` whose words count, skipping
     anything inside `skip`. Both modes read words this way: Follow a link's
     own, search a Page's. */
  function textNodes(root, skip) {
    var nodes = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        return node.parentElement.closest(skip)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      }
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  var NOT_LINK_TEXT = ".outside-mark, .visually-hidden";

  var follow = null;

  function followElement(name) {
    return document.querySelector("[data-follow" + (name ? "-" + name : "") + "]");
  }

  function candidates() {
    var bar = followElement();
    return Array.prototype.slice
      .call(document.querySelectorAll("a[href]"))
      .filter(function (link) {
        return (
          !bar.contains(link) &&
          link.getClientRects().length > 0
        );
      })
      .map(function (link) {
        var nodes = textNodes(link, NOT_LINK_TEXT);
        var text = nodes
          .map(function (node) {
            return node.data;
          })
          .join("");
        return { link: link, nodes: nodes, text: text, label: followLabel(link, text) };
      })
      .filter(function (candidate) {
        return candidate.text.trim() !== "";
      });
  }

  function followLabel(link, text) {
    if (link.matches(".to-toc")) return "up";
    var footnote = link.matches(".footnote-backref") && link.closest("li.footnote");
    return footnote ? footnote.id.replace(/^fn/, "") : text;
  }

  function matchingTextSpans(candidate, terms) {
    if (candidate.label !== candidate.text) {
      if (!terms.length) return [];
      var label = candidate.label.toLowerCase();
      var all = terms.every(function (term) {
        return label.indexOf(term) !== -1;
      });
      return all ? [[0, candidate.text.length]] : null;
    }
    var haystack = candidate.text.toLowerCase();
    var spans = [];
    for (var i = 0; i < terms.length; i++) {
      var at = haystack.indexOf(terms[i]);
      if (at === -1) return null;
      spans.push([at, at + terms[i].length]);
    }
    spans.sort(function (x, y) {
      return x[0] - y[0];
    });
    return spans.reduce(function (merged, span) {
      var last = merged[merged.length - 1];
      if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
      else merged.push(span);
      return merged;
    }, []);
  }

  /* Hit letters are wrapped in marks, not drawn with the Highlight API,
     because a highlight pseudo-element cannot take the highlighter-pen background. */
  function previouslyDrawnLetters(candidate, piece) {
    var before = (candidate.drawn || []).filter(function (drawn) {
      return drawn.at === piece.at;
    })[0];
    return before ? Math.min(before.length, piece.end - piece.start) : 0;
  }

  /* Reads only: the fraction of the stroke still undrawn. The wipe animates
     from it, so a stroke continued after typing starts where it stopped. */
  function undrawnFraction(mark, letters) {
    if (letters === 0) return 1;
    var text = mark.firstChild;
    var range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, letters);
    var drawn = range.getBoundingClientRect().width / mark.getBoundingClientRect().width;
    return Math.max(0, 1 - drawn);
  }

  /* Marks only: splits `length` characters from `at` out of `node` and wraps
     them in a mark of `className`. Splitting a node from its own end keeps
     every earlier offset valid under a later split. */
  function wrapRange(node, at, length, className) {
    var text = node.splitText(at);
    text.splitText(length);
    var mark = document.createElement("mark");
    mark.className = className;
    text.parentNode.replaceChild(mark, text);
    mark.appendChild(text);
    return mark;
  }

  /* Marks only: writes the DOM and returns the hits for the caller to measure.
     filterFollow measures every candidate's hits after every candidate's DOM
     work, so a keystroke lays out once instead of once per hit. */
  function markHits(candidate, spans) {
    var pieces = [];
    var offset = 0;
    candidate.nodes.forEach(function (node) {
      var length = node.data.length;
      spans.forEach(function (span) {
        var start = Math.max(span[0], offset);
        var end = Math.min(span[1], offset + length);
        if (start < end) {
          pieces.push({ node: node, at: start, start: start - offset, end: end - offset });
        }
      });
      offset += length;
    });
    var hits = [];
    pieces.reverse().forEach(function (piece) {
      var mark = wrapRange(
        piece.node,
        piece.start,
        piece.end - piece.start,
        "follow-hit"
      );
      hits.push({ mark: mark, letters: previouslyDrawnLetters(candidate, piece) });
    });
    candidate.drawn = pieces.map(function (piece) {
      return { at: piece.at, length: piece.end - piece.start };
    });
    return hits;
  }

  /* Clearing writes each mark's text back over it, then normalizes each
     affected parent once: normalizing per mark rescans the same parent for
     every hit it holds. */
  function unmarkHits(selector) {
    var parents = new Set();
    document.querySelectorAll(selector).forEach(function (mark) {
      var parent = mark.parentNode;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parents.add(parent);
    });
    parents.forEach(function (parent) {
      parent.normalize();
    });
  }

  function destination(link) {
    var url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return url.href;
    return url.pathname + url.search + url.hash;
  }

  function showFollowStatus() {
    var count = follow.matches.length;
    var status;
    if (follow.current !== -1) status = "[" + (follow.current + 1) + "/" + count + "]";
    else if (count === 0) status = "[no matches]";
    else if (count === 1) status = "[1 match]";
    else status = "[" + count + " matches]";
    followElement("status").textContent = status;
    var target =
      follow.current !== -1
        ? follow.matches[follow.current].link
        : count === 1
          ? follow.matches[0].link
          : null;
    followElement("target").textContent = target ? "→ " + destination(target) : "";
  }

  function filterFollow(query) {
    var terms = queryTerms(query);
    unmarkHits("mark.follow-hit");
    if (follow.current !== -1) {
      follow.matches[follow.current].link.classList.remove("follow-current");
      follow.current = -1;
    }
    var hits = [];
    follow.matches = follow.candidates.filter(function (candidate) {
      candidate.nodes = textNodes(candidate.link, NOT_LINK_TEXT);
      var spans = matchingTextSpans(candidate, terms);
      candidate.link.classList.toggle("follow-lit", spans !== null);
      if (spans) hits = hits.concat(markHits(candidate, spans));
      else candidate.drawn = [];
      return spans !== null;
    });
    var undrawn = hits.map(function (hit) {
      return undrawnFraction(hit.mark, hit.letters);
    });
    hits.forEach(function (hit, index) {
      hit.mark.style.setProperty("--undrawn", undrawn[index]);
    });
    showFollowStatus();
  }

  function startFollow() {
    stopPageSearch(false);
    hidePreview();
    follow = {
      opener: document.activeElement,
      candidates: candidates(),
      matches: [],
      current: -1
    };
    document.documentElement.classList.add("following");
    followElement("veil").hidden = false;
    followElement().hidden = false;
    var input = followElement("input");
    input.value = "";
    filterFollow("");
    input.focus();
  }

  function stopFollow(restoreFocus) {
    if (!follow) return;
    follow.candidates.forEach(function (candidate) {
      candidate.link.classList.remove("follow-lit", "follow-current");
    });
    unmarkHits("mark.follow-hit");
    document.documentElement.classList.remove("following");
    followElement("veil").hidden = true;
    followElement().hidden = true;
    var opener = follow.opener;
    follow = null;
    if (restoreFocus && opener && typeof opener.focus === "function") {
      opener.focus({ preventScroll: true });
    } else if (document.activeElement === followElement("input")) {
      document.activeElement.blur();
    }
  }

  function openLink(link) {
    stopFollow(false);
    link.click();
  }

  function inView(element, bar) {
    var rect = element.getBoundingClientRect();
    var edge = bar.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= Math.min(window.innerHeight, edge.top);
  }

  /* A step that wraps round, so a reader keeps going one way. */
  function wrapIndex(index, count) {
    return ((index % count) + count) % count;
  }

  function selectMatch(index) {
    var count = follow.matches.length;
    var next = wrapIndex(index, count);
    if (follow.current !== -1) {
      follow.matches[follow.current].link.classList.remove("follow-current");
    }
    follow.current = next;
    var link = follow.matches[next].link;
    link.classList.add("follow-current");
    showFollowStatus();
    if (!inView(link, followElement())) {
      link.scrollIntoView({ behavior: behavior(), block: "center" });
    }
  }

  function startCycling(backward) {
    var inSight = [];
    follow.matches.forEach(function (match, index) {
      if (inView(match.link, followElement())) inSight.push(index);
    });
    if (!inSight.length) selectMatch(backward ? -1 : 0);
    else selectMatch(backward ? inSight[inSight.length - 1] : inSight[0]);
  }

  function followOnKey(event) {
    var key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      stopFollow(true);
      return;
    }
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    var cycling = follow.current !== -1;
    if (key === "Tab") {
      event.preventDefault();
      if (!follow.matches.length) return;
      var step = event.shiftKey ? -1 : 1;
      if (cycling) selectMatch(follow.current + step);
      else startCycling(event.shiftKey);
    } else if (key === "Enter") {
      event.preventDefault();
      if (cycling) {
        openLink(follow.matches[follow.current].link);
      } else if (follow.matches.length === 1) {
        openLink(follow.matches[0].link);
      } else if (follow.matches.length > 1) {
        startCycling(false);
      }
    }
  }

  function followOnClick(event) {
    if (!follow) return;
    var target = event.target;
    if (followElement().contains(target)) return;
    var link = typeof target.closest === "function" ? target.closest("a.follow-lit") : null;
    stopFollow(!link);
  }

  /* In-Page Search: `/` reads the Page itself, not the Pages it links to. It
     shares the Follow bar, so a reader who knows one mode knows the other:
     type, tab through the hits, Enter to keep them, n and N to step, Esc to
     clear. */

  var NOT_PAGE_TEXT = ".site-nav, .site-footer, .visually-hidden, .outside-mark, .ann-ui, svg";

  /* A hit is found over a block's whole text, so a phrase still matches when
     inline markup splits it. Every Page text node belongs to its nearest
     block, so a list item and the paragraph inside it never count the same
     words twice. */
  var PAGE_BLOCKS =
    "p, li, h1, h2, h3, h4, h5, h6, figcaption, td, th, pre, blockquote, dt, dd";

  var pageSearch = null;

  function pageSearchElement(name) {
    return document.querySelector(
      "[data-page-search" + (name ? "-" + name : "") + "]"
    );
  }

  /* Lowercasing can change a string's length (`İ` folds to two code units),
     so an offset read from the folded text need not index the original. Each
     code point is therefore folded on its own and kept as it is when the fold
     changes its UTF-16 length: a hit never runs past the text it marks, and a
     letter that folds to more than itself only matches itself. Final sigma
     folds with sigma, so `ς` and `σ` are one letter either way round, and a
     supplementary letter folds as the surrogate pair it is. */
  function foldText(text) {
    var folded = "";
    var at = 0;
    while (at < text.length) {
      var letter = String.fromCodePoint(text.codePointAt(at));
      var lower = letter.toLowerCase();
      if (lower.length === letter.length) {
        letter = lower === "\u03c2" ? "\u03c3" : lower;
      }
      folded += letter;
      at += letter.length;
    }
    return folded;
  }

  /* Reads only: the blocks in reading order, each with the text nodes it owns
     and each node's offset in the block's text. Only the Page's own words: the
     nav and the footer are chrome, an outside mark and the words beside it are
     not text the reader reads, and neither is a Diagram. */
  function pageBlocks() {
    var page = document.querySelector("main.page");
    var blocks = [];
    var owner = new Map();
    textNodes(page, NOT_PAGE_TEXT).forEach(function (node) {
      var block = node.parentElement.closest(PAGE_BLOCKS);
      if (!block) return;
      var entry = owner.get(block);
      if (!entry) {
        entry = { nodes: [] };
        owner.set(block, entry);
        blocks.push(entry);
      }
      entry.nodes.push(node);
    });
    return blocks.map(function (entry) {
      var text = "";
      var spans = entry.nodes.map(function (node) {
        var span = { node: node, start: text.length };
        text += node.data;
        return span;
      });
      return { text: text, spans: spans };
    });
  }

  /* Reads only: every hit of one literal needle in one block, in order, as the
     pieces of the block's text nodes that hold it. Literal and
     case-insensitive, like Vim's `/`, so nothing in the query is a pattern and
     nothing in the Page has to be escaped. A hit that inline markup splits is
     still one hit. Hits arrive in increasing offset order, so the span cursor
     only moves forward: one block costs spans + hits, not spans per hit. */
  function blockHits(block, needle) {
    var haystack = foldText(block.text);
    var hits = [];
    var cursor = 0;
    var at = haystack.indexOf(needle);
    while (at !== -1) {
      var end = at + needle.length;
      while (
        cursor < block.spans.length &&
        block.spans[cursor].start + block.spans[cursor].node.data.length <= at
      ) {
        cursor += 1;
      }
      var pieces = [];
      for (var index = cursor; index < block.spans.length; index += 1) {
        var span = block.spans[index];
        if (span.start >= end) break;
        var start = Math.max(at, span.start);
        var stop = Math.min(end, span.start + span.node.data.length);
        if (start < stop) {
          pieces.push({
            node: span.node,
            at: start - span.start,
            length: stop - start
          });
        }
      }
      if (pieces.length) hits.push(pieces);
      at = haystack.indexOf(needle, end);
    }
    return hits;
  }

  function pageHits(needle) {
    var hits = [];
    pageBlocks().forEach(function (block) {
      blockHits(block, needle).forEach(function (hit) {
        hits.push(hit);
      });
    });
    return hits;
  }

  /* Marks only: writes the DOM and returns one `marks` list per hit, in reading
     order, for the caller to measure once the whole Page is marked. A node is
     split from its own end, so no earlier offset moves under a later split,
     and each node is walked once however many hits it holds. */
  function markPageHits(hits) {
    var byNode = new Map();
    hits.forEach(function (pieces) {
      pieces.forEach(function (piece) {
        var list = byNode.get(piece.node);
        if (!list) {
          list = [];
          byNode.set(piece.node, list);
        }
        list.push(piece);
      });
    });
    byNode.forEach(function (pieces) {
      pieces
        .slice()
        .sort(function (a, b) {
          return b.at - a.at;
        })
        .forEach(function (piece) {
          piece.mark = wrapRange(piece.node, piece.at, piece.length, "page-hit");
        });
    });
    return hits.map(function (pieces) {
      return {
        marks: pieces.map(function (piece) {
          return piece.mark;
        })
      };
    });
  }

  /* Empty is the only query that clears: a query of spaces is searched like
     any other, and finds the spaces between the words. Only a query with no
     hit is left without a current one. */
  function showPageSearchStatus() {
    var status = "";
    if (pageSearch.current !== -1) {
      status = "[" + (pageSearch.current + 1) + "/" + pageSearch.matches.length + "]";
    } else if (pageSearch.query) {
      status = "[no matches]";
    }
    pageSearchElement("status").textContent = status;
  }

  /* Reads only: the reader's place wins. A hit with any part showing above
     the bar is the one they will see, even when it straddles the bar's top
     edge; with nothing showing, the first below it, and a Page whose hits are
     all above the view wraps round to the top. A hit is as wide as its first
     mark. */
  function firstPageMatch() {
    var edge = Math.min(
      window.innerHeight,
      pageSearchElement().getBoundingClientRect().top
    );
    var below = -1;
    for (var index = 0; index < pageSearch.matches.length; index += 1) {
      var rect = pageSearch.matches[index].marks[0].getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < edge) return index;
      if (rect.top >= edge && below === -1) below = index;
    }
    return below === -1 ? 0 : below;
  }

  /* Every piece of the current hit wears the ink, so a hit inline markup split
     reads as one; its first piece is where the reader is taken. The whole pass
     reads geometry before it writes, so one hit costs one layout. */
  function selectPageMatch(index) {
    var count = pageSearch.matches.length;
    var next = wrapIndex(index, count);
    var marks = pageSearch.matches[next].marks;
    var seen = inView(marks[0], pageSearchElement());
    if (pageSearch.current !== -1) {
      pageSearch.matches[pageSearch.current].marks.forEach(function (mark) {
        mark.classList.remove("is-current");
      });
    }
    pageSearch.current = next;
    marks.forEach(function (mark) {
      mark.classList.add("is-current");
    });
    showPageSearchStatus();
    if (!seen) {
      marks[0].scrollIntoView({ behavior: behavior(), block: "center" });
    }
  }

  /* n and N wrap, so a reader can keep going in one direction round the
     Page. A hit is always current whenever there is one, so the step starts
     from it; Tab is the same move. */
  function stepPageSearch(step) {
    if (!pageSearch || !pageSearch.matches.length) return;
    selectPageMatch(pageSearch.current + step);
  }

  function filterPageSearch(query) {
    unmarkHits("mark.page-hit");
    pageSearch.query = query;
    pageSearch.matches = [];
    pageSearch.current = -1;
    var needle = foldText(query);
    if (needle === "") {
      showPageSearchStatus();
      return;
    }
    pageSearch.matches = markPageHits(pageHits(needle));
    if (pageSearch.matches.length) selectPageMatch(firstPageMatch());
    else showPageSearchStatus();
  }

  function startPageSearch() {
    if (pageSearch) stopPageSearch(false);
    hidePreview();
    closeOverlay();
    pageSearch = {
      opener: document.activeElement,
      query: "",
      matches: [],
      current: -1
    };
    pageSearchElement().hidden = false;
    var input = pageSearchElement("input");
    input.value = "";
    showPageSearchStatus();
    input.focus();
  }

  function stopPageSearch(restoreFocus) {
    if (!pageSearch) return;
    var input = pageSearchElement("input");
    var last = pageSearch.opener;
    unmarkHits("mark.page-hit");
    pageSearchElement().hidden = true;
    pageSearch = null;
    if (restoreFocus && last && typeof last.focus === "function") {
      last.focus({ preventScroll: true });
    } else if (document.activeElement === input) {
      input.blur();
    }
  }

  /* Confirming keeps every mark and gives the keys back to the Page, with the
     bar left as the count and the hints for what comes next. */
  function confirmPageSearch() {
    if (!pageSearch) return;
    if (!pageSearch.matches.length) {
      stopPageSearch(true);
      return;
    }
    pageSearchElement("input").blur();
  }

  /* Losing the box is confirming when a hit is kept: the marks stay and n / N
     step them. With nothing kept there is nothing to confirm, so the bar
     closes and the Page is left clean. */
  function pageSearchOnBlur() {
    if (!pageSearch) return;
    if (pageSearch.matches.length) return;
    stopPageSearch(false);
  }

  /* The bar has two states and focus is the whole of them: a focused box is
     typing, a blurred box with a hit kept is confirmed. Clicking back into
     the box therefore returns to typing, and Enter and Tab act again. */
  function pageSearchIsTyping() {
    return (
      pageSearch !== null &&
      document.activeElement === pageSearchElement("input")
    );
  }

  /* While the reader types, the bar takes only the keys it owns: every other
     key is a letter going into the box. */
  function pageSearchOnKey(event) {
    var key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      stopPageSearch(true);
      return;
    }
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === "Tab") {
      event.preventDefault();
      stepPageSearch(event.shiftKey ? -1 : 1);
    } else if (key === "Enter") {
      event.preventDefault();
      confirmPageSearch();
    }
  }

  /* Contents: t opens the Page's list as an overlay, with the cursor on the
     section being read, so it also answers "where am I". j / k move the
     cursor, the mouse chooses the row it is over, Enter goes to the heading,
     and Esc or t closes. */

  var contents = null;

  function startContents() {
    var element = document.querySelector('[data-overlay="contents"]');
    var list = element && element.querySelector(".contents-list");
    if (!element || !list) return;
    var entries = Array.prototype.slice
      .call(list.querySelectorAll('a[href^="#"]'))
      .map(function (link) {
        return { link: link, heading: document.getElementById(link.hash.slice(1)) };
      })
      .filter(function (entry) {
        return entry.heading;
      });
    if (!entries.length) return;
    contents = {
      element: element,
      dialog: element.querySelector(".contents-dialog"),
      entries: entries,
      cursor: -1,
      location: -1
    };
    /* A plain click jumps like Enter does, so focus returns to the opener
       afterwards; left to the browser, the fragment would take focus first
       and leave it on the body. */
    list.addEventListener("click", function (event) {
      var link = event.target.closest("a");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      var entry = entryFor(link);
      if (!entry) return;
      event.preventDefault();
      goTo(entry, false);
    });
    /* Hovering a row moves the cursor there, so a click or Enter lands where
       the pointer is. Only the mouse is followed: a tap already jumps on its
       own, and touch scrolling must not move the cursor. */
    list.addEventListener("pointermove", contentsOnPointer, { passive: true });
  }

  /* The last mouse position, so a scroll under a resting pointer is not read
     as movement. See contentsOnPointer. */
  var pointerAt = { x: -1, y: -1 };

  /* A key that scrolls the list under a still pointer makes the browser report
     the row now beneath it, which must not drag the cursor back with it: only a
     position that differs from the last one counts as movement. Pointer moves
     do not scroll the list either, since that would slide it under the mouse. */
  function contentsOnPointer(event) {
    if (event.pointerType !== "mouse") return;
    var moved = event.clientX !== pointerAt.x || event.clientY !== pointerAt.y;
    pointerAt.x = event.clientX;
    pointerAt.y = event.clientY;
    if (!moved) return;
    var link = event.target.closest("a");
    var entry = link ? entryFor(link) : null;
    if (!entry) return;
    setCursor(contents.entries.indexOf(entry), false);
  }

  function entryFor(link) {
    for (var index = 0; index < contents.entries.length; index += 1) {
      if (contents.entries[index].link === link) return contents.entries[index];
    }
    return null;
  }

  function contentsIsOpen() {
    return contents !== null && overlay === contents.element;
  }

  /* The section being read: the last heading above the reading line. At the
     bottom of a Page long enough to scroll, a short final section cannot
     reach that line, so there the last heading still in view is the one being
     read. A Page that does not scroll is never at its bottom, so a short Page
     reads from its first section. Read when the overlay opens, which is the
     only moment it is needed. */
  function readingIndex() {
    var height = window.innerHeight;
    var room = document.documentElement.scrollHeight - height;
    var bottom = room > 4 && window.scrollY >= room - 1;
    var line = bottom ? height : 120;
    var index = 0;
    contents.entries.forEach(function (entry, position) {
      if (entry.heading.getBoundingClientRect().top <= line) index = position;
    });
    return index;
  }

  function markEntry(position) {
    var entry = contents.entries[position];
    entry.link.classList.toggle("is-cursor", position === contents.cursor);
    if (position === contents.location) {
      entry.link.setAttribute("aria-current", "location");
    } else {
      entry.link.removeAttribute("aria-current");
    }
  }

  /* An open starts from a clean list: the marks of the previous open would
     otherwise linger on rows that are no longer read or under the cursor. */
  function clearMarks() {
    contents.entries.forEach(function (entry) {
      entry.link.classList.remove("is-cursor");
      entry.link.removeAttribute("aria-current");
    });
  }

  /* A clamped cursor repaints nothing, and a real move touches only the row
     it leaves and the row it enters. Only a key brings the row into view:
     scrolling for the mouse would move the list under it. */
  function setCursor(index, reveal) {
    var last = contents.entries.length - 1;
    var next = Math.max(0, Math.min(last, index));
    if (next === contents.cursor) return;
    var previous = contents.cursor;
    contents.cursor = next;
    if (reveal) {
      contents.entries[next].link.scrollIntoView({
        block: "nearest",
        behavior: behavior()
      });
    }
    if (previous !== -1) markEntry(previous);
    markEntry(next);
  }

  /* Every open marks afresh: the reading row is both the location and where
     the cursor starts, and it is scrolled into view inside the list even
     when the list was left scrolled elsewhere. */
  function openContents() {
    contents.location = readingIndex();
    contents.cursor = contents.location;
    openOverlay("contents");
    clearMarks();
    var link = contents.entries[contents.cursor].link;
    markEntry(contents.cursor);
    link.scrollIntoView({ block: "nearest", behavior: behavior() });
    contents.dialog.focus({ preventScroll: true });
  }

  /* Pushing the hash already in the URL would need a second Back to leave it,
     which the inline Contents link does not ask for either. */
  function goTo(entry, replace) {
    closeOverlay();
    entry.heading.scrollIntoView({ behavior: behavior(), block: "start" });
    var hash = entry.link.hash;
    if (replace || hash === window.location.hash) {
      window.history.replaceState(null, "", hash);
    } else {
      window.history.pushState(null, "", hash);
    }
  }

  function goToCursor() {
    goTo(contents.entries[contents.cursor], true);
  }

  function contentsOnKey(event) {
    var key = event.key;
    if (key === "Enter") {
      event.preventDefault();
      goToCursor();
      return;
    }
    if (key === "t") {
      event.preventDefault();
      closeOverlay();
      return;
    }
    var step = 0;
    if (key === "j" || key === "ArrowDown") step = 1;
    else if (key === "k" || key === "ArrowUp") step = -1;
    else return;
    /* The page's own j / k must not scroll under the overlay. */
    event.preventDefault();
    setCursor(contents.cursor + step, true);
  }

  /* Likes: the service keeps one count per Page and nothing about the reader,
     so this browser remembers only whether it left the Like (ADR 0010). */

  var like = null;

  /* Storage can refuse to be handed over, read or written (private mode, a
     full quota). Either way only the memory of the Like is lost: the heart,
     the count and the requests go on working. */
  function withLikeStorage(operation) {
    try {
      return operation(window.localStorage);
    } catch (error) {
      return null;
    }
  }

  function likeRequest(method) {
    var url = like.api + "/likes?page=" + encodeURIComponent(like.slug);
    return window.fetch(url, { method: method }).then(function (response) {
      if (!response.ok) throw new Error("likes: " + response.status);
      return response.json();
    });
  }

  function showLikeCount(count) {
    like.shown = count;
    /* No count is the same as no Likes: a Page nobody liked must not say so. */
    if (!count) {
      like.slot.hidden = true;
      like.count.textContent = "";
      return;
    }
    like.count.textContent = count === 1 ? "1 like" : count + " likes";
    like.slot.hidden = false;
  }

  function applyLike(liked, count) {
    like.liked = liked;
    like.button.classList.toggle("is-liked", liked);
    like.button.setAttribute("aria-pressed", liked ? "true" : "false");
    /* The unliked button shows its invitation, so its name must say the same
       words (WCAG 2.5.3); the template's label is that one source. A liked
       button shows no text, so its name may say what the click does. */
    like.button.setAttribute(
      "aria-label",
      liked ? "Remove your like" : like.unliked
    );
    showLikeCount(count);
    withLikeStorage(function (storage) {
      if (liked) storage.setItem(like.key, "1");
      else storage.removeItem(like.key);
    });
  }

  /* The state the service has confirmed, and the toggle that learned it. A
     failed toggle goes back to this, never to a state the reader was only
     shown by an earlier toggle the service may not have accepted. */
  function confirmLike(liked, count, op) {
    /* An older reply says nothing newer than the state already confirmed. */
    if (op < like.confirmed.op) return;
    like.confirmed = { liked: liked, count: count, op: op };
  }

  function loadLikeCount() {
    /* A count read before the reader touched the heart says nothing about a
       Like left after it. */
    var op = like.op;
    likeRequest("GET")
      .then(function (data) {
        if (op !== like.op) return;
        /* The count belongs to the Like this browser remembers, so it is that
           state the service has now confirmed. */
        confirmLike(like.confirmed.liked, data.count, op);
        showLikeCount(data.count);
      })
      .catch(function () {
        /* The heart still works without a count. */
        if (op === like.op) showLikeCount(null);
      });
  }

  function toggleLike() {
    var was = like.liked;
    var before = like.shown;
    /* Only the latest toggle may draw or roll back: a slower reply or a
       failure that lands after a newer one belongs to a state already gone. */
    var op = (like.op += 1);
    var liked = !was;
    /* The reader's own Like counts at once, before the request goes, and never
       takes the count below what an empty Page has. */
    var count = before === null ? null : Math.max(0, before + (liked ? 1 : -1));
    applyLike(liked, count);
    if (!like.api) return;
    likeRequest(liked ? "POST" : "DELETE")
      .then(function (data) {
        /* Once the request lands, the service's count is the truth, even when
           a newer toggle is the one that draws. */
        confirmLike(liked, data.count, op);
        if (op === like.op) showLikeCount(data.count);
      })
      .catch(function () {
        /* What the service refused stays neither drawn nor remembered: the
           reader sees the state it did confirm. */
        if (op === like.op) {
          applyLike(like.confirmed.liked, like.confirmed.count);
        }
      });
  }

  function likeOnKey(event) {
    if (!like) return;
    event.preventDefault();
    var box = like.button.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= window.innerHeight) {
      toggleLike();
      return;
    }
    /* `l` never likes a heart the reader cannot see. */
    like.button.scrollIntoView({ behavior: behavior(), block: "center" });
    like.button.focus({ preventScroll: true });
  }

  function setUpLike() {
    var button = document.querySelector("button[data-like]");
    if (!button) return;
    var key = "like:" + window.location.pathname;
    /* A Like this browser already left is drawn at once and still: the reader
       has seen it drawn, it must not draw itself again on every visit. */
    var remembered = !!withLikeStorage(function (storage) {
      return storage.getItem(key) === "1";
    });
    like = {
      button: button,
      count: document.querySelector("[data-like-count]"),
      slot: document.querySelector(".like-count"),
      /* Absent in Preview, where the heart toggles and nothing is sent. */
      api: button.parentElement.getAttribute("data-likes-api"),
      /* The words the button shows while unliked, as the template names it. */
      unliked: button.getAttribute("aria-label"),
      slug: window.location.pathname,
      key: key,
      liked: false,
      shown: null,
      /* What the browser remembers is all the service has confirmed so far:
         there is no count yet, and no toggle has asked for one. */
      confirmed: { liked: remembered, count: null, op: 0 },
      /* Bumped by every toggle, so a reply can tell it is still the latest. */
      op: 0
    };
    applyLike(remembered, null);
    button.addEventListener("click", toggleLike);
    if (like.api) loadLikeCount();
  }

  /* Keys */

  function onKey(event) {
    var key = event.key;
    /* An embedded esbozo-editor takes every key while it is on the page, as if
       it were alone: the Preview leaves a Diagram's keys to it, wherever the
       focus happens to be. */
    if (document.querySelector("esbozo-editor")) return;
    if (follow) {
      followOnKey(event);
      return;
    }
    if (pageSearchIsTyping()) {
      pageSearchOnKey(event);
      return;
    }
    if (key === "Escape") {
      if (pageSearch) {
        event.preventDefault();
        stopPageSearch(true);
        return;
      }
      if (overlay) {
        event.preventDefault();
        closeOverlay();
      } else {
        hidePreview();
      }
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTyping(event.target)) return;
    if (contentsIsOpen()) {
      contentsOnKey(event);
      return;
    }
    if (key === "/") {
      event.preventDefault();
      startPageSearch();
      return;
    }
    if (key === "o") {
      event.preventDefault();
      openSearch();
      return;
    }
    if (key === "?") {
      event.preventDefault();
      if (overlay) {
        closeOverlay();
      } else {
        openOverlay("keys");
      }
      return;
    }
    if (overlay) return;
    /* n and N move only when there is a hit to move to: on an empty query
       they are plain keys, not swallowed ones. */
    if (pageSearch && pageSearch.matches.length) {
      if (key === "n") {
        event.preventDefault();
        stepPageSearch(1);
        return;
      }
      if (key === "N") {
        event.preventDefault();
        stepPageSearch(-1);
        return;
      }
    }
    if (key === "f") {
      event.preventDefault();
      startFollow();
    } else if (key === "t") {
      if (contents) {
        event.preventDefault();
        openContents();
      }
    } else if (key === "j") {
      event.preventDefault();
      scrollBy(window.innerHeight * 0.12);
    } else if (key === "k") {
      event.preventDefault();
      scrollBy(-window.innerHeight * 0.12);
    } else if (key === "d") {
      event.preventDefault();
      scrollBy(window.innerHeight / 2);
    } else if (key === "u") {
      event.preventDefault();
      scrollBy(-window.innerHeight / 2);
    } else if (key === "g") {
      event.preventDefault();
      scrollTo(0);
    } else if (key === "G") {
      event.preventDefault();
      scrollTo(document.documentElement.scrollHeight);
    } else if (key === "h") {
      event.preventDefault();
      if (window.location.pathname !== "/") window.location.assign("/");
    } else if (key === "l") {
      likeOnKey(event);
    } else if (key === "b") {
      var linked = document.getElementById("linked-from");
      if (linked) {
        event.preventDefault();
        linked.scrollIntoView({ behavior: behavior(), block: "start" });
        linked.focus({ preventScroll: true });
      }
    }
  }

  function footnoteOnClick(event) {
    var note = event.target.closest && event.target.closest("li.footnote");
    if (!note || event.target.closest("a")) return;
    if (String(window.getSelection()).trim() !== "") return;
    var back = note.querySelector(".footnote-backref");
    if (back) back.click();
  }

  var flashLayer = null;

  function flashOnClick(event) {
    var link =
      event.target.closest &&
      event.target.closest(".fn-ref a, a.footnote-backref");
    if (!link) return;
    var landing = document.getElementById(link.hash.slice(1));
    if (!landing) return;
    var parts = landing.matches("li.footnote")
      ? Array.prototype.slice.call(landing.querySelectorAll("p"))
      : [landing];
    landing.classList.add("flash-target");
    afterScroll(function () {
      strike(parts, landing);
    });
  }

  /* The pen waits for the jump's smooth scroll to settle. A jump that does
     not scroll fires no scrollend, nor does a browser without it. */
  function afterScroll(callback) {
    var done = false;
    function go() {
      if (done) return;
      done = true;
      window.removeEventListener("scrollend", go);
      callback();
    }
    window.addEventListener("scrollend", go);
    setTimeout(go, 700);
  }

  function strike(parts, landing) {
    if (flashLayer) flashLayer.remove();
    var layer = document.createElement("div");
    layer.className = "flash-layer";
    layer.setAttribute("aria-hidden", "true");
    var lines = [];
    parts.forEach(function (part) {
      var em = parseFloat(getComputedStyle(part).fontSize);
      textLines(part).forEach(function (rect) {
        lines.push({ rect: rect, em: em });
      });
    });
    lines.forEach(function (line, index) {
      var stroke = document.createElement("span");
      stroke.className = "flash-stroke";
      stroke.style.left = line.rect.left + window.scrollX - 0.13 * line.em + "px";
      stroke.style.top = line.rect.top + window.scrollY + 0.06 * line.em + "px";
      stroke.style.width = line.rect.width + 0.23 * line.em + "px";
      stroke.style.height = line.rect.height - 0.16 * line.em + "px";
      stroke.style.setProperty("--line", index);
      layer.appendChild(stroke);
    });
    layer.style.setProperty("--lines", lines.length);
    document.body.appendChild(layer);
    flashLayer = layer;
    setTimeout(function () {
      layer.remove();
      if (flashLayer !== layer) return;
      flashLayer = null;
      landing.classList.remove("flash-target");
      if (landing === document.activeElement) landing.blur();
    }, 2200 + lines.length * 220);
  }

  function textLines(element) {
    var range = document.createRange();
    var lines = [];
    textNodes(element, ".visually-hidden").forEach(function (node) {
      range.selectNodeContents(node);
      Array.prototype.forEach.call(range.getClientRects(), function (rect) {
        if (rect.width === 0) return;
        var middle = rect.top + rect.height / 2;
        var line = lines.filter(function (line) {
          return middle > line.top && middle < line.bottom;
        })[0];
        if (!line) {
          lines.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
          return;
        }
        line.left = Math.min(line.left, rect.left);
        line.right = Math.max(line.right, rect.right);
        line.top = Math.min(line.top, rect.top);
        line.bottom = Math.max(line.bottom, rect.bottom);
      });
    });
    return lines.map(function (line) {
      return {
        left: line.left,
        top: line.top,
        width: line.right - line.left,
        height: line.bottom - line.top
      };
    });
  }

  /* Wiring */

  startContents();

  document.addEventListener("keydown", onKey);

  setUpLike();

  document.addEventListener("click", followOnClick, true);

  document.addEventListener("click", footnoteOnClick);

  document.addEventListener("click", flashOnClick);

  document.addEventListener("mouseover", function (event) {
    if (follow || overlay) return;
    var link = noteLink(event.target);
    if (link) showPreview(link);
    else hidePreview();
  });

  document.addEventListener("focusin", function (event) {
    if (follow || overlay) return;
    var link = noteLink(event.target);
    if (link) showPreview(link);
  });

  document.addEventListener("focusout", hidePreview);

  document.addEventListener("mouseleave", hidePreview);

  window.addEventListener("scroll", hideShownPreview, { passive: true });
  window.addEventListener("resize", hideShownPreview);

  overlayElements().forEach(function (element) {
    element.addEventListener("click", function (event) {
      if (event.target === element) closeOverlay();
    });
  });

  var openButton = document.querySelector("[data-search-open]");
  if (openButton) {
    openButton.addEventListener("click", function (event) {
      event.preventDefault();
      openSearch();
    });
  }

  var results = document.querySelector("[data-search-results]");
  if (results) {
    results.addEventListener("mouseover", searchOnHover);
  }

  var input = searchInput();
  if (input) {
    input.addEventListener("input", searchOnInput);
    input.addEventListener("keydown", searchOnKey);
  }

  var followInput = followElement("input");
  if (followInput) {
    followInput.addEventListener("input", function (event) {
      filterFollow(event.target.value);
    });
  }

  var pageSearchInput = pageSearchElement("input");
  pageSearchInput.addEventListener("input", function (event) {
    filterPageSearch(event.target.value);
  });
  pageSearchInput.addEventListener("blur", pageSearchOnBlur);

  /* Each Page is a fresh load, so fetch the index before the first open. */
  var whenIdle = window.requestIdleCallback || function (callback) {
    window.setTimeout(callback, 1);
  };
  whenIdle(function () {
    loadIndex().catch(function () {});
  });
})();
