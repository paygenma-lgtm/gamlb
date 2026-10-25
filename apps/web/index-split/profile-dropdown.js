    // Фиксим dropdown меню профиля чтобы не исчезал при наведении
    const userProfile = document.getElementById('userProfile');
    const userDropdown = document.querySelector('.user-dropdown');
    
    if (userProfile && userDropdown) {
      let hideTimeout;
      
      userProfile.addEventListener('mouseenter', () => {
        clearTimeout(hideTimeout);
        userDropdown.style.display = 'block';
      });
      
      userProfile.addEventListener('mouseleave', () => {
        hideTimeout = setTimeout(() => {
          userDropdown.style.display = 'none';
        }, 100);
      });
      
      userDropdown.addEventListener('mouseenter', () => {
        clearTimeout(hideTimeout);
        userDropdown.style.display = 'block';
      });
      
      userDropdown.addEventListener('mouseleave', () => {
        hideTimeout = setTimeout(() => {
          userDropdown.style.display = 'none';
        }, 100);
      });
    }
