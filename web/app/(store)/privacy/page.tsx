export const metadata = { title: 'Privacy policy', description: 'How Ebenoba GH collects, uses, shares and protects personal information.' };
export const revalidate = 3600;

export default function Privacy() {
  return (
    <div className="st-doc">
      <h1>Privacy policy</h1>
      <p className="muted">Last updated: December 2026</p>
      <p>This policy explains what personal information Ebenoba GH (“Ebenoba GH”) collects through the Ebenoba GH app and the website shopebenoba.com, why it is collected, who it is shared with, and the choices available to users. It applies to shoppers, sellers and delivery riders. Ebenoba GH is an online marketplace operating in Ghana and handles personal data in line with the Data Protection Act, 2012 (Act 843) of Ghana.</p>

      <h2>1. Information collected</h2>
      <p><b>Account details.</b> Name, email address, phone number and password (stored in encrypted form). When “Continue with Google” is used, Ebenoba GH receives only the name, email address and profile picture that Google shares for sign-in. No other Google data is accessed.</p>
      <p><b>Orders and delivery.</b> Delivery addresses and locations, order history, items bought, delivery status, reviews and wishlist.</p>
      <p><b>Payments.</b> Payments are processed by Paystack. Card numbers, mobile money PINs and bank passwords are entered with Paystack and are never seen or stored by Ebenoba GH. Ebenoba GH keeps the payment reference, amount, channel and status, and the details needed to send a refund.</p>
      <p><b>Sellers.</b> Business name, contact details, product listings and photos, and the bank or mobile money details needed to pay out earnings.</p>
      <p><b>Photos.</b> Product photos uploaded by sellers. When a customer reports an item that broke in transport, a photo taken with the app camera, showing the delivery rider holding the broken item with the rider’s face visible, is collected as evidence.</p>
      <p><b>Shopping assistant.</b> Messages typed to the shopping assistant, the answers given, and short notes the assistant saves about shopping preferences (for example a budget or preferred brands).</p>
      <p><b>Usage and device information.</b> Products viewed and searched, if tracking consent is given in the app, and a push-notification token for the phone. Basic technical data such as device type and error reports is processed to keep the service working.</p>

      <h2>2. How the information is used</h2>
      <ul>
        <li>To create and secure accounts, take and deliver orders, process payments, refunds and seller payouts.</li>
        <li>To send order updates and login codes by notification, email and SMS.</li>
        <li>To decide return requests, using the evidence photo.</li>
        <li>To answer questions and suggest products through the shopping assistant, and to send occasional conversation starters that can be paused or switched off in Account.</li>
        <li>To recommend products and show relevant offers, only where tracking consent was given.</li>
        <li>To prevent fraud and abuse, to resolve disputes, and to meet legal and accounting obligations.</li>
      </ul>
      <p>Personal information is not sold.</p>

      <h2>3. Who receives the information</h2>
      <p>Information is shared only as needed to provide the service:</p>
      <ul>
        <li><b>Sellers</b> receive the customer’s name, phone number and delivery address for orders placed with them, and <b>delivery riders</b> receive the details needed to deliver. Rider names and contact details are shown to the customer for that delivery.</li>
        <li><b>Paystack</b> processes payments, refunds and transfers to sellers.</li>
        <li><b>Supabase</b> (database, sign-in and file storage) and <b>Vercel</b> (website hosting) host the service.</li>
        <li><b>Brevo</b> sends emails, and <b>mNotify</b> sends SMS messages.</li>
        <li><b>Anthropic</b> processes shopping-assistant messages and, for return requests, the evidence photo, to generate answers and run an automatic check. This also covers photos of product packaging that sellers upload to the Smart Add tool. Data sent for this purpose is used to provide the response.</li>
        <li><b>Google</b> provides sign-in where the customer chooses it.</li>
        <li>Authorities, where the law requires it.</li>
      </ul>
      <p>Some of these providers process data outside Ghana. Ebenoba GH uses providers that apply appropriate security safeguards.</p>

      <h2>4. Evidence photos and delivery riders</h2>
      <p>Return evidence photos show the delivery rider’s face. They are stored privately and can be seen only by the customer, the seller concerned and Ebenoba GH staff handling the return. They are used only to decide the return and to resolve related disputes, and are not published. Riders are informed of this when they join.</p>

      <h2>5. How long information is kept</h2>
      <p>Account and order records are kept while the account is active and afterwards for as long as needed for refunds, disputes, tax and legal requirements. Shopping-assistant chats and saved notes are deleted at any time by using the Clear button in the chat. Return evidence photos are kept only as long as needed to resolve the return and any dispute.</p>

      <h2>6. Choices and rights</h2>
      <ul>
        <li>Access, correct or update account details in Account.</li>
        <li>Turn tracking-based recommendations off in Account, and pause or switch off assistant conversation starters.</li>
        <li>Turn off notifications in the phone settings.</li>
        <li>Ask for a copy of personal data, or for the account and personal data to be deleted, by contacting Ebenoba GH using the details below. Some records, such as completed orders and payments, must be kept for legal reasons.</li>
      </ul>

      <h2>7. Security</h2>
      <p>Data is sent over encrypted connections, access is restricted by account and role, and private files are stored in protected storage. No online service can be guaranteed completely secure, so users should keep passwords private and use a different password for each service.</p>

      <h2>8. Children</h2>
      <p>Ebenoba GH is not directed at children under 18, and personal information of children is not knowingly collected.</p>

      <h2>9. Changes to this policy</h2>
      <p>This policy may be updated from time to time. The date at the top shows the latest version, and important changes are announced in the app or by email.</p>

      <h2>10. Contact</h2>
      <p>Privacy questions and requests can be sent to <a href="mailto:privacy@shopebenoba.com">privacy@shopebenoba.com</a>.</p>
      <p className="muted" style={{ marginTop: 28 }}>This policy is a working draft and should be reviewed by a qualified legal adviser. The contact address must be a mailbox that is actually monitored before the policy is submitted to Google.</p>
    </div>
  );
}
