        // Kunci zoom: cubit 2 jari, ketuk 2x, Ctrl + scroll, Ctrl +/-/0
        ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (e) {
            document.addEventListener(e, function (ev) { ev.preventDefault(); });
        });
        document.addEventListener('touchmove', function (ev) {
            if (ev.touches && ev.touches.length > 1) ev.preventDefault();
        }, { passive: false });
        var _tap = 0;
        document.addEventListener('touchend', function (ev) {
            var n = Date.now();
            if (n - _tap < 300) ev.preventDefault();
            _tap = n;
        }, { passive: false });
        window.addEventListener('wheel', function (ev) {
            if (ev.ctrlKey) ev.preventDefault();
        }, { passive: false });
        window.addEventListener('keydown', function (ev) {
            if ((ev.ctrlKey || ev.metaKey) && ['+', '=', '-', '_', '0'].indexOf(ev.key) > -1) ev.preventDefault();
        });
    
