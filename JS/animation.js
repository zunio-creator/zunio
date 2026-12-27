
/* =========================================
   ZUNIO SCROLL REVEAL
========================================= */

document.addEventListener("DOMContentLoaded", () => {

    const elements = document.querySelectorAll(
        ".section-block, .media-card, .content-block-card, .callout-card, .banner-glass-card"
    );

    elements.forEach(element => {
        element.classList.add("reveal");
    });

    const observer = new IntersectionObserver((entries, observer) => {

        entries.forEach(entry => {

            if (entry.isIntersecting) {
                entry.target.classList.add("show");
                observer.unobserve(entry.target);
            }

        });

    }, {
        threshold: 0.15
    });

    elements.forEach(element => {
        observer.observe(element);
    });

});
