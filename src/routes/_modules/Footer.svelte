<script lang="ts">
  import { captureClickThis } from "#lib/analytics";
  import githubIcon from "./github-mark.svg";

  import NavLink from "./NavLink.svelte";
  import { footerNavColumns, termsOfServiceLink } from "./navLinks";

  interface Props {
    footerHeight: number;
  }

  let { footerHeight = $bindable() }: Props = $props();

  const navClick = captureClickThis("footer nav");
</script>

<footer bind:clientHeight={footerHeight}>
  <div class="footer-wrap">
    <nav>
      {#each footerNavColumns as column (column.links[0].href)}
        <div class="footer-column">
          <ul>
            {#each column.links as link (link.href)}
              <NavLink
                {link}
                variant="footer"
                onclick={() => navClick(link.label)}
                onkeypress={() => navClick(link.label)}
              />
            {/each}
          </ul>
        </div>
      {/each}
    </nav>
    <div class="mobile-footer-links">
      <ul>
        <NavLink
          link={termsOfServiceLink}
          variant="footer"
          onclick={() => navClick(termsOfServiceLink.label)}
          onkeypress={() => navClick(termsOfServiceLink.label)}
        />
      </ul>
    </div>
    <div class="details">
      <a href="https://github.com/ChrisAntreasian/ca2022Site" target="_blank">
        <div class="github-icon" style={`--github-icon: ${githubIcon}`}></div>
        <img src={githubIcon} alt="check the source out on github" />
        <h4>Built with SvelteKit</h4>
      </a>
      <span>&copy; Christopher Antreasian</span>
    </div>
  </div>
</footer>

<style>
  footer {
    width: 100%;
    bottom: 0;
    display: flex;
    justify-content: center;
    min-height: var(--footer-height);
    background-image: linear-gradient(var(--o-md) 75%, var(--o-dk));
    border-top: 0.5rem solid var(--b-dk);
  }
  .footer-wrap {
    max-width: var(--wrapper-width);
    display: flex;
    justify-content: space-between;
    width: 100%;
  }
  nav {
    display: flex;
    gap: 3rem;
    padding: 1rem 1rem 1rem 0;
  }
  .mobile-footer-links {
    display: none;
  }
  ul {
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: flex-start;
    list-style: none;
    background: var(--background);
    background-size: contain;
  }
  a {
    color: var(--off-bk);
    font-size: 1rem;
    letter-spacing: 0.05em;
    text-decoration: none;
    transition: color 0.2s linear;
    transition: transform 0.1s linear;
    color: var(--b-dk);
    font-family: "josefin-bold";
  }
  .details {
    display: flex;
    flex-direction: column;
    font-size: 0.75rem;
    justify-content: center;
    align-items: flex-end;
    padding: 1rem 1rem 1rem 0;
  }
  .details h4,
  .details span {
    font-size: 1rem;
    font-family: "josefin-italic";
  }
  h4 {
    letter-spacing: 0rem;
    line-height: 1rem;
    color: var(--b-dk);
  }
  .details a {
    display: flex;
    align-items: flex-end;
    padding: 0.5rem 0;
    transition: color 0.2s linear;
    transition: transform 0.1s linear;
  }
  .details a:hover {
    transform: scale(1.15);
    color: var(--b-md);
  }
  .details a img,
  .details a h4 {
    color: var(--b-dk);
  }
  .details img {
    height: 1.25rem;
    margin-right: 0.5rem;
    filter: invert(13%) sepia(33%) saturate(1000%) hue-rotate(180deg)
      brightness(100%) contrast(100%);
  }
  .details a:hover h4 {
    color: var(--b-md);
  }
  .details a:hover img {
    filter: invert(25%) sepia(57%) saturate(500%) hue-rotate(170deg)
      brightness(90%) contrast(100%);
  }

  @media (max-width: 767.98px) {
    .footer-wrap {
      flex-direction: column;
    }
    footer {
      height: auto;
      padding: 1rem 0;
    }
    nav {
      flex-direction: column;
      gap: 1rem;
      padding: 0 1rem;
    }
    .footer-wrap > nav:first-child {
      display: none;
    }
    .mobile-footer-links {
      display: flex;
      padding: 0 1rem;
    }
    h4 {
      line-height: 1.5rem;
    }
    .details {
      align-items: flex-start;
      padding: 1rem;
    }
    .details a {
      align-items: center;
    }
  }
</style>
