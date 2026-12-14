 

(() => {
    'use strict';

    const patterns = [
        /sakiko/i,
        /some annoying phrase/i,
        /specific_user_signature/i
    ];

    const selector = 'ytd-comment-view-model';

    function inspect(comment) {
       // if (comment.dataset.softBanned) return;

        const text = comment.textContent || '';
        myalert(-1,comment.textContent)
        if (!patterns.some(p => p.test(text))) return;

        comment.dataset.softBanned = '1';

        // Hide the matching comment
       // comment.style.display = 'none';

        // Remove image sources where possible
       if (0) comment.querySelectorAll('img').forEach(img => {
            img.removeAttribute('src');
            img.removeAttribute('srcset');
        });

        console.log('[SoftBan]', text.slice(0, 100));
    }

    function scan(root) {
        if (root.nodeType !== 1) return;

        if (root.matches?.(selector)) {
            inspect(root);
        }

        root.querySelectorAll?.(selector).forEach(inspect);
    }

 
document.querySelectorAll(selector).forEach(inspect);
   setInterval(() => {
    //document.querySelectorAll(selector).forEach(inspect);
}, 3000);
})();