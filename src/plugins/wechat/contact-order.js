export function shuffleContacts(contacts, random = Math.random) {
  const pinned = contacts.filter((contact) => contact.pinned);
  const original = contacts.filter((contact) => !contact.pinned);
  const unpinned = [...original];
  for (let index = unpinned.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [unpinned[index], unpinned[other]] = [unpinned[other], unpinned[index]];
  }
  if (
    unpinned.length > 1 &&
    unpinned.every((contact, index) => contact === original[index])
  )
    unpinned.push(unpinned.shift());
  return [...pinned, ...unpinned];
}

export function shuffleContactNodes(root) {
  const list = root.querySelector(".wc-contact-list");
  if (!list) return;
  const contacts = [...list.children].map((node) => ({
    node,
    pinned: node.classList.contains("pinned"),
  }));
  for (const { node } of shuffleContacts(contacts)) list.append(node);
}
